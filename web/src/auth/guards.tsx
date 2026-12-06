import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, lastSlug } from './AuthProvider';
import { Spinner } from '@/components/ui';
import { ShieldX, PackageX } from 'lucide-react';
import type { Module } from '@/types';
import { MODULE_INFO } from '@/lib/modules';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <div className="flex h-screen items-center justify-center"><Spinner label="Loading your workspace..." /></div>;
  if (status === 'anonymous' || !user) {
    const slug = lastSlug();
    return <Navigate to={slug ? `/i/${slug}/login` : '/login'} replace state={{ from: loc.pathname + loc.search }} />;
  }
  // Institution admins must finish setup before using the app.
  const inst = user.institution;
  if (inst && !inst.setupCompleted && user.roles.includes('INSTITUTION_ADMIN') && inst.subscription.status !== 'EXPIRED' && !loc.pathname.startsWith('/app/setup')) return <Navigate to="/app/setup" replace />;
  return <>{children}</>;
}

/** UI-level permission gate. The API enforces the same permission on every endpoint. */
export function RequirePermission({ perm, any, children }: { perm?: string; any?: string[]; children: ReactNode }) {
  const { can, canAny } = useAuth();
  const ok = perm ? can(perm) : any ? canAny(...any) : true;
  if (!ok) return <Forbidden />;
  return <>{children}</>;
}

export function Can({ perm, children, fallback = null }: { perm: string; children: ReactNode; fallback?: ReactNode }) {
  const { can } = useAuth();
  return <>{can(perm) ? children : fallback}</>;
}

export function Forbidden() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <ShieldX className="h-12 w-12 text-red-300" />
      <h2 className="mt-3 text-lg font-semibold text-slate-800">Access denied</h2>
      <p className="mt-1 text-sm text-slate-500">You do not have permission to view this page. Ask your administrator for access.</p>
    </div>
  );
}

/** Blocks pages of modules that are not in the institution's plan. */
export function RequireModule({ module, children }: { module: Module; children: ReactNode }) {
  const { hasModule, user } = useAuth();
  if (hasModule(module)) return <>{children}</>;
  const pf = user?.platform;
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <PackageX className="h-12 w-12 text-slate-300" />
      <h2 className="mt-3 text-lg font-semibold text-slate-800">{MODULE_INFO[module].label} is not in your plan</h2>
      <p className="mt-1 max-w-md text-sm text-slate-500">{MODULE_INFO[module].description}. To add it, contact {pf?.companyName ?? 'support'}{pf ? ` at ${pf.supportPhone} or ${pf.supportEmail}` : ''}.</p>
    </div>
  );
}
