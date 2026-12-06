import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Clock, Crown, BadgeCheck, Globe,
  LayoutDashboard, Users, GraduationCap, BookOpen, Receipt, Wallet, BedDouble, BarChart3, Settings, ScrollText, Building2,
  Menu, X, LogOut, KeyRound, ChevronDown, Layers, CalendarPlus, CalendarCheck, CalendarDays, NotebookPen, ClipboardCheck, IndianRupee, BadgeIndianRupee,
  UserCircle, Megaphone, AlertTriangle, Gauge, Package, SlidersHorizontal, UsersRound, type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { useBranding } from '@/theme/BrandingProvider';
import { P } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { InstitutionLogo, Avatar } from '@/components/Logo';
import { safeImageUrl } from '@/lib/security';
import { ChangePasswordModal } from '@/features/auth/ChangePasswordModal';
import { daysBetween, fmtDate, toISODate } from '@/lib/format';
import type { Module } from '@/types';
import { Countdown } from '@/components/Countdown';
import { Button } from '@/components/ui';
import { SubscribeModal } from '@/features/billing/SubscribeModal';

interface NavItem { to: string; label: string; icon: LucideIcon; perm?: string; any?: string[]; module?: Module }
interface NavGroup { title?: string; items: NavItem[] }

const NAV: NavGroup[] = [
  { items: [
    { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: P.DASHBOARD_VIEW },
    { to: '/app/insights', label: 'Insights', icon: BarChart3, perm: P.DASHBOARD_VIEW },
    { to: '/app/me', label: 'My Workspace', icon: UserCircle, perm: P.SELF_SERVICE, module: 'STAFF' },
  ] },
  { title: 'Students', items: [
    { to: '/app/students', label: 'Students', icon: Users, perm: P.STUDENT_VIEW, module: 'STUDENTS' },
    { to: '/app/attendance', label: 'Student Attendance', icon: ClipboardCheck, perm: P.STUDENT_ATTENDANCE, module: 'STUDENTS' },
    { to: '/app/schedule', label: 'Timetable & Calendar', icon: CalendarDays, any: [P.STUDENT_ATTENDANCE, P.ACADEMIC_MANAGE], module: 'STUDENTS' },
    { to: '/app/exams', label: 'Tests & Marks', icon: NotebookPen, perm: P.EXAM_MANAGE, module: 'STUDENTS' },
    { to: '/app/academic', label: 'Classes & Subjects', icon: BookOpen, perm: P.ACADEMIC_MANAGE, module: 'STUDENTS' },
  ] },
  { title: 'Fees', items: [
    { to: '/app/payments/collect', label: 'Record Payment', icon: Wallet, perm: P.PAYMENT_RECORD, module: 'FEES' },
    { to: '/app/payments', label: 'Payments', icon: Receipt, perm: P.PAYMENT_VIEW, module: 'FEES' },
    { to: '/app/fees/generate', label: 'Generate Charges', icon: CalendarPlus, perm: P.FEE_GENERATE, module: 'FEES' },
    { to: '/app/fees/setup', label: 'Fee Setup', icon: Layers, perm: P.FEE_SETUP, module: 'FEES' },
  ] },
  { title: 'Staff', items: [
    { to: '/app/staff', label: 'Staff & Teachers', icon: GraduationCap, perm: P.STAFF_VIEW, module: 'STAFF' },
    { to: '/app/staff/attendance', label: 'Staff Attendance & Leave', icon: CalendarCheck, any: [P.STAFF_ATTENDANCE, P.LEAVE_APPROVE], module: 'STAFF' },
    { to: '/app/payroll', label: 'Salary & Payroll', icon: BadgeIndianRupee, perm: P.PAYROLL_VIEW, module: 'PAYROLL' },
  ] },
  { title: 'Hostel', items: [
    { to: '/app/hostel', label: 'Hostel Dashboard', icon: BedDouble, perm: P.HOSTEL_VIEW, module: 'HOSTEL' },
    { to: '/app/hostel/allocations', label: 'Allocations', icon: ScrollText, perm: P.HOSTEL_VIEW, module: 'HOSTEL' },
    { to: '/app/hostel/setup', label: 'Hostels, Rooms & Beds', icon: Building2, perm: P.HOSTEL_MANAGE, module: 'HOSTEL' },
  ] },
  { title: 'Accounts & Insights', items: [
    { to: '/app/expenses', label: 'Expenses', icon: IndianRupee, perm: P.EXPENSE_VIEW, module: 'EXPENSES' },
    { to: '/app/reports', label: 'Reports', icon: BarChart3, any: [P.REPORT_VIEW, P.EXPENSE_VIEW] },
    { to: '/app/audit', label: 'Audit Log', icon: ScrollText, perm: P.AUDIT_VIEW },
    { to: '/app/settings', label: 'Settings', icon: Settings, any: [P.INSTITUTION_MANAGE, P.BRANDING_MANAGE, P.USER_MANAGE] },
  ] },
  { title: 'App Owner', items: [
    { to: '/app/platform', label: 'Owner Dashboard', icon: Gauge, perm: P.PLATFORM_VIEW },
    { to: '/app/platform/institutions', label: 'Institutions', icon: Building2, perm: P.PLATFORM_VIEW },
    { to: '/app/platform/plans', label: 'Plans & Modules', icon: Package, perm: P.PLATFORM_ADMIN },
    { to: '/app/platform/payments', label: 'Subscription Payments', icon: BadgeCheck, perm: P.PLATFORM_BILLING },
    { to: '/app/platform/website', label: 'Website & Offers', icon: Globe, perm: P.PLATFORM_ADMIN },
    { to: '/app/platform/team', label: 'Company Team', icon: UsersRound, perm: P.PLATFORM_TEAM },
    { to: '/app/platform/settings', label: 'Company Settings', icon: SlidersHorizontal, perm: P.PLATFORM_ADMIN },
  ] },
];
const EXACT = ['/app/payments', '/app/hostel', '/app/staff', '/app/platform'];
const ROLE_LABEL: Record<string, string> = { SUPER_ADMIN: 'super admin', COMPANY_ADMIN: 'company admin', COMPANY_SUPPORT: 'support', COMPANY_ACCOUNTS: 'accounts' };

export function AppLayout() {
  const { user, can, canAny, logout, hasModule } = useAuth();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pwd, setPwd] = useState(false);
  const noticeKey = `th_notice_${(user?.platform?.announcement?.text ?? '').length}_${(user?.platform?.announcement?.text ?? '').slice(0, 24)}`;
  const [hideNotice, setHideNoticeState] = useState(() => { try { return localStorage.getItem(noticeKey) === '1'; } catch { return false; } });
  const setHideNotice = (v: boolean) => { setHideNoticeState(v); try { localStorage.setItem(noticeKey, v ? '1' : '0'); } catch { /* private mode */ } };
  const loc = useLocation();
  useEffect(() => { setOpen(false); setMenu(false); }, [loc.pathname]);
  const nav = useNavigate();
  const inst = user?.institution;
  const pf = user?.platform;
  useBranding(inst?.branding, inst?.name ?? pf?.companyName ?? 'Platform');
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => (!i.module || hasModule(i.module)) && (i.perm ? can(i.perm) : i.any ? canAny(...i.any) : true)) })).filter((g) => g.items.length);
  const sub = inst?.subscription;
  const left = sub ? daysBetween(toISODate(), sub.validUntil) : null;
  const banner = safeImageUrl(inst?.branding.bannerUrl);
  const contact = pf ? `${pf.companyName} · ${pf.supportPhone} · ${pf.supportEmail}` : '';
  const canPay = can(P.INSTITUTION_MANAGE);
  const [payOpen, setPayOpen] = useState(false);
  // After the free trial / plan ends, the payment popup opens by itself once per browser session.
  useEffect(() => {
    if (sub?.status !== 'EXPIRED' || !canPay || !inst) return;
    const k = `th_paywall_${inst.id}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, '1'); setPayOpen(true);
  }, [sub?.status, canPay, inst]);

  const sidebar = (
    <aside className="flex h-full w-[min(17rem,84vw)] flex-col bg-brand-dark text-white lg:w-64">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <InstitutionLogo url={inst?.branding.logoUrl} name={inst?.name ?? pf?.companyName ?? 'TuitionHub'} className="bg-white/10" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{inst?.name ?? pf?.companyName ?? 'Platform'}</p>
          <p className="truncate text-xs text-white/60">{inst ? inst.branding.tagline || sub?.planName : 'App owner console'}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-label="Main">
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.title && <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">{g.title}</p>}
            {g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={EXACT.includes(i.to)} onClick={() => setOpen(false)}
                className={({ isActive }) => cn('flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-sm transition lg:py-2', isActive ? 'bg-white/15 font-medium text-white' : 'text-white/75 hover:bg-white/10 hover:text-white')}>
                <i.icon className="h-4 w-4 shrink-0" />{i.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 px-4 py-3 text-[11px] leading-snug text-white/40">Powered by {pf?.companyName ?? 'SR Software Technologies'}</div>
    </aside>
  );

  return (
    <div className="flex h-[100dvh] overflow-hidden">
      <div className="no-print hidden lg:block">{sidebar}</div>
      {open && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="relative h-full shadow-2xl">{sidebar}</div>
          <button className="relative ml-2 mt-3 h-9 rounded-full bg-white p-2" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-3 sm:px-4">
          <button className="-ml-1 rounded-md p-2 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <div className="flex min-w-0 flex-1 items-center gap-2 lg:hidden">
            <InstitutionLogo url={inst?.branding.logoUrl} name={inst?.name ?? pf?.companyName ?? 'TuitionHub'} className="h-8 w-8 shrink-0 text-xs" />
            <p className="truncate text-sm font-semibold text-slate-800">{inst?.name ?? pf?.companyName ?? 'TuitionHub'}</p>
          </div>
          <div className="hidden flex-1 lg:block" />
          {sub?.status === 'TRIAL' && left !== null && <span className={cn('shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold sm:hidden', left <= 7 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')} title="Free trial days left">{left}d trial</span>}
          {sub?.status === 'TRIAL' && <span className={cn('hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex', (left ?? 99) <= 7 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}><Clock className="h-3.5 w-3.5" />Free trial ends in <Countdown until={sub.validUntil} compact /></span>}
          {sub?.status === 'ACTIVE' && left !== null && left <= 15 && <span className="hidden rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 sm:inline">Plan renews in {left} days</span>}
          {canPay && sub && (sub.status !== 'ACTIVE' || (left ?? 99) <= 15) && <Button size="sm" className="shrink-0" onClick={() => setPayOpen(true)}><Crown className="h-3.5 w-3.5" /><span className="hidden sm:inline">{sub.status === 'TRIAL' ? 'Choose plan' : sub.status === 'EXPIRED' ? 'Pay now' : 'Renew'}</span><span className="sm:hidden">{sub.status === 'EXPIRED' ? 'Pay' : 'Plan'}</span></Button>}
          <div className="relative">
            <button className="flex shrink-0 items-center gap-1 rounded-lg px-1 py-1 hover:bg-slate-100 sm:gap-2 sm:px-2" onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu}>
              <Avatar name={user?.name ?? '?'} size="sm" />
              <div className="hidden text-left sm:block">
                <p className="text-sm font-medium leading-tight text-slate-800">{user?.name}</p>
                <p className="text-xs leading-tight text-slate-500">{user?.roles.map((r) => ROLE_LABEL[r] ?? r.replace('INSTITUTION_', '').replace('_', ' ').toLowerCase()).join(', ')}</p>
              </div>
              <ChevronDown className="hidden h-4 w-4 text-slate-400 sm:block" />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                <div className="border-b border-slate-100 px-3 py-2"><p className="truncate text-sm font-medium text-slate-800">{user?.name}</p><p className="truncate text-xs text-slate-500">{user?.email}</p></div>
                {can(P.SELF_SERVICE) && hasModule('STAFF') && <button role="menuitem" className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50" onClick={() => { setMenu(false); nav('/app/me'); }}><UserCircle className="h-4 w-4" />My workspace</button>}
                <button role="menuitem" className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50" onClick={() => { setMenu(false); setPwd(true); }}><KeyRound className="h-4 w-4" />Change password</button>
                <button role="menuitem" className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50" onClick={async () => { setMenu(false); await logout(); nav(inst ? `/i/${inst.slug}/login` : '/login', { replace: true }); }}><LogOut className="h-4 w-4" />Sign out</button>
              </div>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-y-auto pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
          {sub?.status === 'EXPIRED' && (
            <div className="no-print flex flex-wrap items-start gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 sm:flex-nowrap sm:text-sm" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">{sub.isTrial ? 'Your free trial ended' : 'Your plan expired'} on <b>{fmtDate(sub.validUntil)}</b>. Your data is safe and you can view it, but changes are paused. {canPay ? 'Choose a plan and pay to continue.' : 'Please ask your institution owner to renew.'}<span className="hidden sm:inline"> Help: {contact}.</span></span>
              {canPay && <Button size="sm" variant="danger" onClick={() => setPayOpen(true)}>Choose plan & pay</Button>}
            </div>
          )}
          {sub?.status === 'TRIAL' && canPay && (left ?? 99) <= 7 && (
            <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:text-sm">
              <Clock className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1">Free trial ends on <b>{fmtDate(sub.validUntil)}</b><span className="hidden sm:inline">. Choose a plan now so your work is not interrupted</span>.</span>
              <Countdown until={sub.validUntil} compact className="font-semibold" />
              <Button size="sm" onClick={() => setPayOpen(true)}>Choose plan</Button>
            </div>
          )}
          {pf?.announcement?.active && !hideNotice && inst && (
            <div className={cn('no-print flex items-start gap-2 border-b px-4 py-2 text-xs sm:text-sm', pf.announcement.level === 'warning' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900')}>
              <Megaphone className="mt-0.5 h-4 w-4 shrink-0" /><span className="line-clamp-2 flex-1 sm:line-clamp-none">{pf.announcement.text}</span>
              <button onClick={() => setHideNotice(true)} aria-label="Dismiss announcement" className="-m-1 p-1"><X className="h-4 w-4" /></button>
            </div>
          )}
          {banner && <div className="no-print h-28 w-full bg-cover bg-center sm:h-36" style={{ backgroundImage: `url("${banner.replace(/"/g, '%22')}")` }} role="img" aria-label="Institution banner" />}
          <div className="mx-auto max-w-7xl p-4 sm:p-6"><Outlet /></div>
          <footer className="no-print px-6 pb-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} {pf?.companyName ?? 'SR Software Technologies'} · <a href="/terms" target="_blank" rel="noopener" className="hover:underline">Terms</a> · <a href="/privacy" target="_blank" rel="noopener" className="hover:underline">Privacy</a></footer>
        </main>
      </div>
      <BottomNav groups={groups} onMore={() => setOpen(true)} />
      <ChangePasswordModal open={pwd} onClose={() => setPwd(false)} />
      {payOpen && <SubscribeModal open onClose={() => setPayOpen(false)} expired={sub?.status === 'EXPIRED'} />}
    </div>
  );
}

/** Phone bottom bar: the 4 most useful pages for this user + "More" (opens the full menu). */
const BOTTOM_PRIORITY: [string, string][] = [
  ['/app/dashboard', 'Home'], ['/app/platform', 'Home'], ['/app/attendance', 'Attendance'], ['/app/students', 'Students'], ['/app/platform/institutions', 'Institutes'],
  ['/app/payments/collect', 'Collect'], ['/app/platform/payments', 'Payments'], ['/app/me', 'My day'], ['/app/hostel', 'Hostel'], ['/app/staff/attendance', 'Staff att.'],
  ['/app/staff', 'Staff'], ['/app/platform/website', 'Website'], ['/app/payments', 'Payments'], ['/app/payroll', 'Payroll'],
];
function BottomNav({ groups, onMore }: { groups: { items: NavItem[] }[]; onMore: () => void }) {
  const all = groups.flatMap((g) => g.items);
  const picked: (NavItem & { short: string })[] = [];
  for (const [to, short] of BOTTOM_PRIORITY) {
    const it = all.find((i) => i.to === to);
    if (it && picked.length < 4 && !picked.some((p) => p.to === to)) picked.push({ ...it, short });
  }
  if (!picked.length) return null;
  return (
    <nav aria-label="Quick" className="no-print fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      {picked.map((i) => (
        <NavLink key={i.to} to={i.to} end={EXACT.includes(i.to)} className={({ isActive }) => cn('flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-brand' : 'text-slate-500')}>
          {({ isActive }) => <><span className={cn('rounded-full px-3 py-0.5', isActive && 'bg-brand-light')}><i.icon className="h-5 w-5" /></span><span className="truncate">{i.short}</span></>}
        </NavLink>
      ))}
      <button onClick={onMore} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-slate-500"><span className="px-3 py-0.5"><Menu className="h-5 w-5" /></span>More</button>
    </nav>
  );
}
