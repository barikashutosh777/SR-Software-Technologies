import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { PublicShell } from '@/features/landing/PublicShell';
import { safeRedirect } from '@/lib/security';
import { isCompanyUser } from '@/types';
import { SignInForm, homeFor } from './SignInForm';

const DEMO = [
  { email: 'admin@sunrise.test', label: 'Institute owner (all modules)' }, { email: 'teacher@sunrise.test', label: 'Teacher' }, { email: 'staff@sunrise.test', label: 'Employee' },
  { email: 'admin@greenfield.test', label: 'Owner on free trial' }, { email: 'admin@zenith.test', label: 'Owner, trial ended' },
  { email: 'super@tuitionhub.test', label: 'App owner (SR Software)' }, { email: 'support@tuitionhub.test', label: 'Company support staff' },
];

/**
 * One login page for everyone: institute owners, staff and the app owner's team.
 * The server finds the account from the email. If the same email exists in several institutions, the user picks one.
 */
export function UnifiedLoginPage() {
  const { status, user, logoutReason } = useAuth();
  const nav = useNavigate(); const loc = useLocation();
  if (status === 'authenticated') return <Navigate to={homeFor(user)} replace />;
  return (
    <PublicShell title="Welcome back" subtitle="Sign in with the email and password you use for TuitionHub.">
      {logoutReason && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{logoutReason}</div>}
      <SignInForm slug="" forgotHref="/forgot-password" demo={DEMO}
        onDone={(u) => nav(isCompanyUser(u) ? '/app/platform' : safeRedirect((loc.state as { from?: string } | null)?.from), { replace: true })} />
      <div className="mt-6 space-y-2 text-center text-sm text-slate-500">
        <p>New institution? <Link to="/register" className="font-semibold text-brand hover:underline">Join free for 30 days</Link></p>
        <p><Link to="/login/institution" className="hover:underline">Sign in with your institution code instead</Link></p>
      </div>
    </PublicShell>
  );
}
