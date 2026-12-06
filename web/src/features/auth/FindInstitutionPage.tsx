import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button, Input } from '@/components/ui';
import { isValidSlug } from '@/lib/security';
import { useBranding } from '@/theme/BrandingProvider';
import { env } from '@/config/env';

export function FindInstitutionPage() {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const nav = useNavigate();
  useBranding(null);
  return (
    <AuthLayout title="Sign in" subtitle="Enter your institution code to continue">
      <form onSubmit={(e) => { e.preventDefault(); const s = code.trim().toLowerCase(); if (s !== 'platform' && !isValidSlug(s)) return setErr('Enter a valid institution code, e.g. sunrise-academy'); nav(`/i/${s}/login`); }} className="space-y-4" noValidate>
        <Input label="Institution code" placeholder="sunrise-academy" value={code} onChange={(e) => { setCode(e.target.value); setErr(''); }} error={err} autoFocus autoComplete="organization" maxLength={50} />
        <Button type="submit" className="w-full">Continue</Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500"><Link to="/login" className="font-medium text-brand hover:underline">Sign in with email instead</Link></p>
      <p className="mt-2 text-center text-sm text-slate-500">New institution? <Link to="/register" className="font-medium text-brand hover:underline">Register for a free trial</Link></p>
      {env.useMock && (
        <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
          <p className="font-semibold">Demo mode</p>
          <p className="mt-1">Institution codes: <b>sunrise-academy</b> (all modules), <b>greenfield-coaching</b> (students & fees, trial), <b>lotus-hostel</b> (hostel only), <b>zenith-classes</b> (expired). App owner: <b>platform</b>.</p>
        </div>
      )}
    </AuthLayout>
  );
}
