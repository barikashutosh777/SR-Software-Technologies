import { useCallback, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { authApi } from '@/api/auth';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button, Input, Spinner } from '@/components/ui';
import { CaptchaField } from '@/components/security/CaptchaField';
import { OtpStep } from '@/components/security/OtpStep';
import { useAuth } from '@/auth/AuthProvider';
import { apiErrorMessage } from '@/lib/http';
import { passwordRules } from '@/lib/security';
import type { CaptchaAnswer, OtpChallenge } from '@/types';
import { PasswordStrength } from './PasswordFields';
import { homeFor } from './SignInForm';

/** Old email reset links are replaced by SMS codes: send people to the new page. */
export function ResetPasswordPage() {
  return <Navigate to="/forgot-password" replace />;
}

/**
 * Activation / password link created by an admin (team invite, staff login, owner reset).
 * The person proves they hold the registered mobile with an SMS code, then sets a password.
 */
export function AcceptInvitePage() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const nav = useNavigate();
  const { setSession } = useAuth();
  const { data: invite, isLoading, error: loadError } = useQuery({ queryKey: ['invite', token], queryFn: () => authApi.invite(token), enabled: token.length > 10, retry: false });
  const [captcha, setCaptcha] = useState<CaptchaAnswer | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onCaptcha = useCallback((v: CaptchaAnswer | null) => setCaptcha(v), []);
  const reset = invite?.kind === 'RESET';
  const pwErr = password && !passwordRules.regex.test(password) ? passwordRules.message : '';

  if (!token || loadError) return (
    <AuthLayout title="Link not valid" subtitle="This link is invalid, already used or has expired.">
      <p className="text-sm text-slate-600">Ask your administrator to send a new link, or <Link to="/forgot-password" className="text-brand underline">reset your password with an SMS code</Link>.</p>
    </AuthLayout>
  );
  if (isLoading || !invite) return <Spinner className="h-screen" />;

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (!captcha) { setError('Please type the number shown in the picture.'); return; }
    setBusy(true);
    try { setChallenge(await authApi.inviteOtp(token, captcha)); }
    catch (err) { setError(apiErrorMessage(err)); setCaptchaKey((k) => k + 1); }
    finally { setBusy(false); }
  };

  return (
    <AuthLayout title={reset ? 'Set a new password' : 'Activate your account'} subtitle={reset ? `Account: ${invite.email}` : `Join ${invite.organization}`}>
      {!challenge ? (
        <form className="space-y-4" onSubmit={send} noValidate>
          <div className="rounded-xl border border-slate-200 p-3 text-sm">
            <p className="font-semibold text-slate-800">{invite.name}</p>
            <p className="text-slate-500">{invite.email}</p>
            <p className="mt-1 text-slate-500">{invite.organization} · {invite.roles.map((r) => r.replace(/_/g, ' ').toLowerCase()).join(', ')}</p>
          </div>
          <p className="flex gap-2 text-sm text-slate-600"><ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />For your security we will send a code to <b className="whitespace-nowrap">{invite.phoneMasked}</b>. If this is not your number, ask your administrator to correct it.</p>
          {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          <CaptchaField onChange={onCaptcha} resetKey={captchaKey} />
          <Button type="submit" className="w-full py-2.5" loading={busy}>Send SMS code</Button>
        </form>
      ) : (
        <OtpStep challenge={challenge} submitText={reset ? 'Save password & sign in' : 'Activate & sign in'} canSubmit={!!password && !pwErr && password === confirm}
          onVerify={async (code) => { const r = await authApi.acceptInvite(token, password, challenge.otpToken, code); setSession(r.accessToken, r.user); nav(homeFor(r.user), { replace: true }); }}
          onResend={() => authApi.resendOtp(challenge.otpToken)}
          onBack={() => { setChallenge(null); setCaptchaKey((k) => k + 1); }}>
          <div>
            <Input label="Choose a password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={pwErr} maxLength={64} />
            <PasswordStrength value={password} />
          </div>
          <Input label="Confirm password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={confirm && confirm !== password ? 'Passwords do not match' : ''} maxLength={64} />
        </OtpStep>
      )}
    </AuthLayout>
  );
}
