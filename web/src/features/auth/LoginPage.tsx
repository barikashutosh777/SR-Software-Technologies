import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { publicApi } from '@/api/auth';
import { useAuth } from '@/auth/AuthProvider';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Spinner } from '@/components/ui';
import { isValidSlug, safeRedirect } from '@/lib/security';
import { useBranding } from '@/theme/BrandingProvider';
import { isCompanyUser } from '@/types';
import { SignInForm, homeFor } from './SignInForm';

const DEMO: Record<string, { email: string; label: string }[]> = {
  'sunrise-academy': [{ email: 'admin@sunrise.test', label: 'Owner / Admin' }, { email: 'accounts@sunrise.test', label: 'Accountant' }, { email: 'teacher@sunrise.test', label: 'Teacher' }, { email: 'warden@sunrise.test', label: 'Warden' }, { email: 'staff@sunrise.test', label: 'Employee' }],
  'greenfield-coaching': [{ email: 'admin@greenfield.test', label: 'Owner (Student & Fees plan, trial)' }],
  'zenith-classes': [{ email: 'admin@zenith.test', label: 'Owner (plan expired)' }],
  'lotus-hostel': [{ email: 'admin@lotus.test', label: 'Owner (Hostel-only plan)' }],
  platform: [{ email: 'super@tuitionhub.test', label: 'App owner (SR Software)' }, { email: 'support@tuitionhub.test', label: 'Company support staff' }],
};

export function LoginPage() {
  const { slug = '' } = useParams();
  const { status, user, logoutReason } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const validSlug = slug === 'platform' || isValidSlug(slug);
  const { data: brand, isLoading, isError } = useQuery({ queryKey: ['branding', slug], queryFn: () => publicApi.branding(slug), enabled: validSlug });
  useBranding(brand?.branding, brand?.name);

  if (status === 'authenticated') return <Navigate to={homeFor(user)} replace />;
  if (!validSlug || isError) return (
    <AuthLayout title="Institution not found" subtitle="Check the link or the institution code and try again.">
      <Link to="/login/institution" className="text-sm font-medium text-brand hover:underline">Enter a different code</Link>
    </AuthLayout>
  );
  if (isLoading) return <Spinner className="h-screen" />;

  return (
    <AuthLayout branding={brand} title="Welcome back" subtitle={`Sign in to ${brand?.name}`}>
      {logoutReason && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{logoutReason}</div>}
      <SignInForm slug={slug} forgotHref={`/i/${slug}/forgot-password`} demo={DEMO[slug]}
        onDone={(u) => nav(isCompanyUser(u) ? '/app/platform' : safeRedirect((loc.state as { from?: string } | null)?.from), { replace: true })} />
      <p className="mt-6 text-center text-sm text-slate-500"><Link to="/login" className="hover:underline">Not {brand?.name}? Sign in here</Link> · <Link to="/" className="hover:underline">Home</Link></p>
    </AuthLayout>
  );
}
