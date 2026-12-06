import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { siteApi } from '@/api/auth';
import { useBranding } from '@/theme/BrandingProvider';
import './landing.css';

/** Split layout for Login and Join, using the company website colours. */
export function PublicShell({ title, subtitle, side, children }: { title: string; subtitle?: string; side?: ReactNode; children: ReactNode }) {
  useBranding(null);
  const { data } = useQuery({ queryKey: ['publicSite'], queryFn: siteApi.get, staleTime: 60_000 });
  const t = data?.site.theme ?? { primary: '#4F46E5', accent: '#F59E0B', dark: '#0B1026', gradientFrom: '#6366F1', gradientTo: '#EC4899', text: '#0F172A' };
  const vars = { '--lp-primary': t.primary, '--lp-accent': t.accent, '--lp-dark': t.dark, '--lp-from': t.gradientFrom, '--lp-to': t.gradientTo } as CSSProperties;
  const name = data?.company.name ?? 'SR Software Technologies';
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div style={vars} className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden p-10 text-white lg:flex lg:flex-col" style={{ background: 'var(--lp-dark)' }}>
        <div className="lp-orb pointer-events-none absolute -left-20 top-10 h-80 w-80 rounded-full" style={{ background: 'var(--lp-from)' }} />
        <div className="lp-orb pointer-events-none absolute -right-16 bottom-0 h-96 w-96 rounded-full" style={{ background: 'var(--lp-to)', animationDelay: '-5s' }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 [perspective:600px]"><div className="lp-grid absolute inset-x-[-50%] top-0 h-[200%]" /></div>
        <Link to="/" className="relative flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold" style={{ background: 'linear-gradient(135deg, var(--lp-from), var(--lp-to))' }}>{initials}</span>
          <span><span className="block font-bold">{name}</span><span className="block text-xs text-white/60">IT services · Software</span></span>
        </Link>
        <div className="relative mt-auto">
          {side ?? (
            <>
              <h2 className="text-3xl font-bold leading-tight">Everything your institute needs, <span className="lp-gradient-text">in one place</span>.</h2>
              <ul className="mt-6 space-y-3 text-white/80">
                {['Students, fees and receipts', 'Attendance, timetable and tests', 'Staff, leave and salary', 'Hostels with colour-coded beds', 'WhatsApp parents in one click'].map((x) => <li key={x} className="flex gap-2"><CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: 'var(--lp-accent)' }} />{x}</li>)}
              </ul>
            </>
          )}
        </div>
        <p className="relative mt-10 text-xs text-white/50">© {new Date().getFullYear()} {name}</p>
      </aside>
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <Link to="/" className="mb-8 inline-flex w-fit items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Back to home</Link>
        <div className="mx-auto w-full max-w-md flex-1">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1.5 text-slate-600">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}