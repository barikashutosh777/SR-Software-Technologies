import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MessageSquareText } from 'lucide-react';
import { Button } from '@/components/ui';
import { apiErrorMessage } from '@/lib/http';
import type { OtpChallenge } from '@/types';
import { env } from '@/config/env';

/**
 * Enter the 6-digit code sent by SMS. Shows a resend timer; `children` can add extra fields (e.g. new password).
 * onVerify should throw on a wrong code; the server's message ("Wrong code. 3 attempts left.") is shown.
 */
export function OtpStep({ challenge, onVerify, onResend, onBack, submitText = 'Verify', children, canSubmit = true }: {
  challenge: OtpChallenge;
  onVerify: (code: string) => Promise<void>;
  onResend: () => Promise<OtpChallenge>;
  onBack?: () => void;
  submitText?: string;
  children?: ReactNode;
  canSubmit?: boolean;
}) {
  const [current, setCurrent] = useState(challenge);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(challenge.resendAfter);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { setCurrent(challenge); setWait(challenge.resendAfter); setCode(''); input.current?.focus(); }, [challenge]);
  useEffect(() => { if (wait <= 0) return; const t = window.setTimeout(() => setWait((w) => w - 1), 1000); return () => window.clearTimeout(t); }, [wait]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code'); return; }
    setBusy(true); setError(null); setInfo(null);
    try { await onVerify(code); }
    catch (err) { setError(apiErrorMessage(err, 'Wrong code. Please try again.')); setCode(''); input.current?.focus(); }
    finally { setBusy(false); }
  };

  const resend = async () => {
    setError(null); setInfo(null);
    try { const c = await onResend(); setCurrent(c); setWait(c.resendAfter); setCode(''); setInfo('A new code has been sent.'); input.current?.focus(); }
    catch (err) { setError(apiErrorMessage(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="flex items-start gap-3 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900">
        <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0" />
        <p>{current.phoneMasked ? <>We sent a 6-digit code by SMS to <b className="whitespace-nowrap">{current.phoneMasked}</b>.</> : (current.message ?? 'We sent a 6-digit code by SMS to your registered mobile number.')} It is valid for {Math.round(current.expiresIn / 60)} minutes.</p>
      </div>
      {current.devCode && (
        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-800">
          {env.useMock ? 'Demo mode' : 'Test mode (no SMS sent)'}: your code is <b className="font-mono text-sm tracking-widest">{current.devCode}</b>
        </div>
      )}
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {info && <div className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{info}</div>}
      <div>
        <label htmlFor="otp" className="label">SMS code</label>
        <input id="otp" ref={input} className="input text-center font-mono text-2xl font-semibold tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code"
          maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
      </div>
      {children}
      <Button type="submit" className="w-full py-2.5" loading={busy} disabled={code.length !== 6 || !canSubmit}>{submitText}</Button>
      <div className="flex items-center justify-between text-sm">
        {onBack ? <button type="button" onClick={onBack} className="text-slate-500 hover:underline">Back</button> : <span />}
        {wait > 0 ? <span className="text-slate-400">Resend code in {wait}s</span>
          : <button type="button" onClick={resend} className="font-medium text-brand hover:underline">Resend code</button>}
      </div>
    </form>
  );
}
