import type { ReactNode } from 'react';
import { safeImageUrl } from '@/lib/security';
import type { PublicBranding } from '@/types';
import { InstitutionLogo } from '@/components/Logo';
import { env } from '@/config/env';
import { COMPANY } from '@/config/company';

/** Split-screen layout for login/register, showing the institution's banner and logo. */
export function AuthLayout({ branding, title, subtitle, children }: { branding?: PublicBranding | null; title: string; subtitle?: string; children: ReactNode }) {
  const banner = safeImageUrl(branding?.branding.bannerUrl);
  const name = branding?.name ?? env.appName;
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand lg:block">
        {banner && <img src={banner} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
        <div className="relative flex h-full flex-col justify-between p-10 text-white">
          <div className="flex items-center gap-3">
            <InstitutionLogo url={branding?.branding.logoUrl} name={name} className="h-12 w-12 bg-white/15" />
            <span className="text-lg font-semibold">{name}</span>
          </div>
          <div>
            <h2 className="text-3xl font-bold leading-tight">{branding?.branding.tagline || 'Students, fees and hostel. All in one place.'}</h2>
            <p className="mt-3 max-w-md text-white/75">Track every rupee, every student and every bed with a clear, auditable history.</p>
          </div>
          <p className="text-xs text-white/50">Secured with encrypted connections and role-based access.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <InstitutionLogo url={branding?.branding.logoUrl} name={name} />
            <span className="font-semibold text-slate-800">{name}</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          <p className="mt-10 text-center text-xs text-slate-400">{env.appName} by {COMPANY.name} · <a className="hover:underline" href="/terms">Terms</a> · <a className="hover:underline" href="/privacy">Privacy</a></p>
        </div>
      </div>
    </div>
  );
}
