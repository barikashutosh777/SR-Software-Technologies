import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronDown, Copy, Gift, LogIn, Mail, MapPin, Menu, MessageCircle, Phone, Sparkles, X, Clock4, Building2 } from 'lucide-react';
import { siteApi } from '@/api/auth';
import { useAuth } from '@/auth/AuthProvider';
import { Countdown } from '@/components/Countdown';
import { Spinner } from '@/components/ui';
import { MODULE_INFO } from '@/lib/modules';
import { money } from '@/lib/format';
import { telLink, whatsappLink } from '@/lib/contact';
import { cn } from '@/lib/utils';
import { isCompanyUser, type PublicSite, type SiteItem } from '@/types';
import { Hero3D } from './Hero3D';
import { SITE_ICONS } from './siteIcons';
import './landing.css';

/** Scroll-reveal for any element with .lp-reveal inside the page. */
function useReveal(dep: unknown) {
  useEffect(() => {
    const els = document.querySelectorAll('.lp-reveal');
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('lp-in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('lp-in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [dep]);
}

function Section({ id, title, subtitle, children, className }: { id: string; title?: string; subtitle?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={cn('scroll-mt-20 px-4 py-20 sm:px-6', className)}>
      <div className="mx-auto max-w-6xl">
        {title && <div className="lp-reveal mx-auto mb-12 max-w-2xl text-center"><h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>{subtitle && <p className="mt-3 text-lg text-slate-600">{subtitle}</p>}</div>}
        {children}
      </div>
    </section>
  );
}

/** Card that tilts in 3D toward the mouse. */
function TiltCard({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current; if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(800px) rotateX(${-y * 8}deg) rotateY(${x * 10}deg) translateZ(6px)`;
  };
  return <div ref={ref} onPointerMove={onMove} onPointerLeave={() => { if (ref.current) ref.current.style.transform = ''; }} className={cn('lp-tilt', className)}>{children}</div>;
}

function ItemCard({ it, showPrice }: { it: SiteItem; showPrice?: boolean }) {
  const Icon = SITE_ICONS[it.icon] ?? Sparkles;
  return (
    <TiltCard className="lp-reveal h-full rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-start justify-between">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl text-white shadow-lg" style={{ background: 'linear-gradient(135deg, var(--lp-from), var(--lp-to))' }}><Icon className="h-6 w-6" /></div>
        {it.badge && <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white" style={{ background: 'var(--lp-accent)' }}>{it.badge}</span>}
      </div>
      <h3 className="mt-4 text-lg font-semibold text-slate-900">{it.title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{it.description}</p>
      {showPrice && it.price && <p className="mt-4 text-sm font-semibold" style={{ color: 'var(--lp-primary)' }}>{it.price}</p>}
    </TiltCard>
  );
}

export function LandingPage() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['publicSite'], queryFn: siteApi.get, staleTime: 60_000 });
  const { status, user } = useAuth();
  const [cycle, setCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [nav, setNav] = useState(false);
  const [bar, setBar] = useState(true);
  const [copied, setCopied] = useState('');
  useReveal(data);
  useEffect(() => { if (data) document.title = data.company.name === 'TuitionHub' ? 'TuitionHub · IT services, software & internships' : `${data.company.name} · TuitionHub`; }, [data]);

  const vars = useMemo(() => {
    const t = data?.site.theme;
    return t ? ({ '--lp-primary': t.primary, '--lp-accent': t.accent, '--lp-dark': t.dark, '--lp-from': t.gradientFrom, '--lp-to': t.gradientTo, color: t.text } as CSSProperties) : undefined;
  }, [data]);

  if (isLoading) return <Spinner className="h-screen" />;
  if (isError || !data) return <div className="flex h-screen flex-col items-center justify-center gap-3 p-6 text-center"><p className="text-slate-600">Could not load the page. Please refresh.</p><Link to="/login" className="font-semibold text-indigo-600">Sign in</Link></div>;

  const { site, company, plans, trialDays } = data as PublicSite;
  const appHref = status === 'authenticated' ? (isCompanyUser(user) ? '/app/platform' : '/app/dashboard') : null;
  const links = [
    site.sections.features && ['#features', 'Features'], site.sections.services && ['#services', 'Services'], site.sections.pricing && ['#pricing', 'Pricing'],
    site.sections.offers && site.offers.length > 0 && ['#offers', 'Offers'], site.sections.faq && ['#faq', 'FAQ'], site.sections.contact && ['#contact', 'Contact'],
  ].filter(Boolean) as [string, string][];
  const wa = whatsappLink(site.contact.whatsapp, `Hello ${company.name}, I would like to know more about TuitionHub.`);
  const copy = async (code: string) => { try { await navigator.clipboard.writeText(code); setCopied(code); setTimeout(() => setCopied(''), 1500); } catch { /* clipboard blocked */ } };
  const yearlySave = (p: PublicSite['plans'][number]) => p.monthlyPrice > 0 ? Math.round((1 - p.yearlyPrice / (p.monthlyPrice * 12)) * 100) : 0;
  const initials = company.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div style={vars} className="min-h-screen bg-white font-sans antialiased">
      {site.announcement.active && site.announcement.text && bar && (
        <div className="relative px-10 py-2 text-center text-sm font-medium text-white" style={{ background: 'linear-gradient(90deg, var(--lp-from), var(--lp-to))' }}>
          <Sparkles className="mr-1.5 inline h-4 w-4" />{site.announcement.text}
          <button className="absolute right-3 top-1/2 -translate-y-1/2 opacity-80 hover:opacity-100" onClick={() => setBar(false)} aria-label="Close announcement"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* nav */}
      <header className="sticky top-0 z-40 border-b border-white/10 backdrop-blur-xl" style={{ background: 'color-mix(in srgb, var(--lp-dark) 88%, transparent)' }}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <a href="#top" className="flex items-center gap-2.5 text-white">
            {company.logoUrl ? <img src={company.logoUrl} alt="" className="h-9 w-9 rounded-lg object-contain" /> : <span className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold" style={{ background: 'linear-gradient(135deg, var(--lp-from), var(--lp-to))' }}>{initials}</span>}
            <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-bold">{company.name}</span><span className="block text-[11px] text-white/60">IT services · Software</span></span>
          </a>
          <nav className="hidden flex-1 items-center justify-center gap-5 lg:flex" aria-label="Sections">{links.map(([h, l]) => <a key={h} href={h} className="text-sm text-white/75 transition hover:text-white">{l}</a>)}</nav>
          <div className="ml-auto hidden items-center gap-2 md:flex">
            {appHref ? <Link to={appHref} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--lp-primary)' }}>Open my dashboard</Link> : <>
              <Link to="/login" className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white"><LogIn className="h-4 w-4" />Login</Link>
              <Link to="/register" className="lp-shine rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-lg" style={{ background: 'linear-gradient(90deg, var(--lp-from), var(--lp-to))' }}>Join as institution</Link>
            </>}
          </div>
          <button className="ml-auto rounded-md p-2 text-white md:hidden" onClick={() => setNav(!nav)} aria-label="Menu" aria-expanded={nav}>{nav ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
        {nav && (
          <div className="border-t border-white/10 px-4 pb-4 md:hidden">
            {links.map(([h, l]) => <a key={h} href={h} onClick={() => setNav(false)} className="block py-2.5 text-white/85">{l}</a>)}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {appHref ? <Link to={appHref} className="col-span-2 rounded-lg py-2.5 text-center font-semibold text-white" style={{ background: 'var(--lp-primary)' }}>Open my dashboard</Link> : <>
                <Link to="/login" className="rounded-lg border border-white/30 py-2.5 text-center font-medium text-white">Login</Link>
                <Link to="/register" className="rounded-lg py-2.5 text-center font-semibold text-white" style={{ background: 'linear-gradient(90deg, var(--lp-from), var(--lp-to))' }}>Join</Link>
              </>}
            </div>
          </div>
        )}
      </header>

      {/* hero */}
      <section id="top" className="relative overflow-hidden px-4 pb-24 pt-14 sm:px-6 sm:pt-20" style={{ background: 'var(--lp-dark)' }}>
        <div className="lp-orb pointer-events-none absolute -left-24 top-0 h-96 w-96 rounded-full" style={{ background: 'var(--lp-from)' }} />
        <div className="lp-orb pointer-events-none absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full" style={{ background: 'var(--lp-to)', animationDelay: '-6s' }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 [perspective:600px]"><div className="lp-grid absolute inset-x-[-50%] top-0 h-[200%]" /></div>
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.05fr_1fr]">
          <div className="text-white">
            {site.hero.badge && <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur"><span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--lp-accent)' }} />{site.hero.badge}</span>}
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">{site.hero.title} {site.hero.highlight && <span className="lp-gradient-text">{site.hero.highlight}</span>}</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/75">{site.hero.subtitle}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="lp-shine inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-base font-semibold text-white shadow-2xl" style={{ background: 'linear-gradient(90deg, var(--lp-from), var(--lp-to))' }}>{site.hero.primaryCta}<ArrowRight className="h-5 w-5" /></Link>
              {site.hero.secondaryCta && <a href="#pricing" className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-6 py-3.5 text-base font-semibold text-white hover:bg-white/10">{site.hero.secondaryCta}</a>}
            </div>
            <p className="mt-4 text-sm text-white/60">{trialDays} days free · No card needed · Cancel any time</p>
            {site.hero.stats.length > 0 && (
              <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4">
                {site.hero.stats.map((s) => <div key={s.label} className="rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur"><dt className="text-xs text-white/60">{s.label}</dt><dd className="text-xl font-bold">{s.value}</dd></div>)}
              </dl>
            )}
          </div>
          <Hero3D primary={site.theme.gradientFrom} accent={site.theme.gradientTo} />
        </div>
      </section>

      {/* how it works */}
      <section className="relative -mt-10 px-4 sm:px-6">
        <div className="mx-auto grid max-w-5xl gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:grid-cols-4">
          {[['1', 'Join', 'Create your institute account in 2 minutes'], ['2', 'Set up', 'Add classes, fees, staff or hostels'], ['3', `${trialDays} days free`, 'Use every feature of your plan'], ['4', 'Choose a plan', 'Pay by UPI or bank transfer and continue']].map(([n, t, d]) => (
            <div key={n} className="lp-reveal flex gap-3 rounded-xl p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: 'linear-gradient(135deg, var(--lp-from), var(--lp-to))' }}>{n}</span>
              <div><p className="font-semibold text-slate-900">{t}</p><p className="text-sm text-slate-600">{d}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* offers */}
      {site.sections.offers && site.offers.length > 0 && (
        <Section id="offers" title="Current offers" subtitle="Use the code when you join or when you pay.">
          <div className="grid gap-5 md:grid-cols-2">
            {site.offers.map((o) => (
              <div key={o.id} className={cn('lp-reveal relative overflow-hidden rounded-2xl p-6 text-white shadow-xl', o.highlight && 'lp-shine')} style={{ background: o.highlight ? 'linear-gradient(135deg, var(--lp-from), var(--lp-to))' : 'var(--lp-dark)' }}>
                <div className="flex items-start gap-3"><Gift className="h-7 w-7 shrink-0" style={{ color: 'var(--lp-accent)' }} /><div><h3 className="text-xl font-bold">{o.title}</h3><p className="mt-1 text-white/80">{o.description}</p></div></div>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button onClick={() => copy(o.code)} className="flex items-center gap-2 rounded-lg border-2 border-dashed border-white/60 px-3 py-1.5 font-mono text-lg font-bold tracking-wider hover:bg-white/10" aria-label={`Copy code ${o.code}`}>{o.code}<Copy className="h-4 w-4 opacity-70" /></button>
                  {copied === o.code && <span className="text-sm">Copied</span>}
                  <span className="text-sm text-white/80">{o.discountPercent > 0 && `${o.discountPercent}% off`}{o.discountPercent > 0 && o.extraFreeDays > 0 && ' + '}{o.extraFreeDays > 0 && `${o.extraFreeDays} extra free days`}</span>
                </div>
                {o.validUntil && <div className="mt-5"><p className="mb-1.5 text-xs uppercase tracking-wide text-white/70">Offer ends in</p><Countdown until={o.validUntil} tone="light" /></div>}
                <Link to={`/register?offer=${encodeURIComponent(o.code)}`} className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-semibold" style={{ color: 'var(--lp-primary)' }}>Use this offer<ArrowRight className="h-4 w-4" /></Link>
              </div>
            ))}
          </div>
        </Section>
      )}

      {site.sections.features && site.features.length > 0 && (
        <Section id="features" title={site.featuresTitle} subtitle={site.featuresSubtitle} className="bg-slate-50">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{site.features.map((f) => <ItemCard key={f.id} it={f} />)}</div>
        </Section>
      )}

      {/* about */}
      <Section id="about">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="lp-reveal">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{site.about.title}</h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-600">{site.about.body}</p>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">{site.about.points.map((p) => <li key={p} className="flex gap-2 text-slate-700"><Check className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--lp-primary)' }} />{p}</li>)}</ul>
          </div>
          <TiltCard className="lp-reveal rounded-3xl text-white shadow-2xl">
            <div className="rounded-3xl p-8" style={{ background: 'linear-gradient(135deg, var(--lp-dark), color-mix(in srgb, var(--lp-from) 60%, var(--lp-dark)))' }}>
              <Building2 className="h-10 w-10" style={{ color: 'var(--lp-accent)' }} />
              <p className="mt-4 text-2xl font-bold">{company.name}</p>
              <p className="mt-2 flex gap-2 text-white/80"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{site.contact.address || company.address}</p>
              {site.contact.hours && <p className="mt-1 flex gap-2 text-white/80"><Clock4 className="mt-0.5 h-4 w-4 shrink-0" />{site.contact.hours}</p>}
              <div className="mt-6 flex flex-wrap gap-2">
                {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-2 text-sm font-semibold"><MessageCircle className="h-4 w-4" />WhatsApp us</a>}
                {telLink(site.contact.phone) && <a href={telLink(site.contact.phone)!} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm font-semibold"><Phone className="h-4 w-4" />Call</a>}
              </div>
            </div>
          </TiltCard>
        </div>
      </Section>

      {site.sections.services && site.services.length > 0 && (
        <Section id="services" title={site.servicesTitle} subtitle={site.servicesSubtitle} className="bg-slate-50">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{site.services.map((s) => <ItemCard key={s.id} it={s} showPrice />)}</div>
        </Section>
      )}

      {site.sections.pricing && plans.length > 0 && (
        <Section id="pricing" title={site.pricingTitle} subtitle={site.pricingSubtitle}>
          <div className="lp-reveal mb-10 flex justify-center">
            <div className="inline-flex rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Billing cycle">
              {(['MONTHLY', 'YEARLY'] as const).map((c) => <button key={c} role="radio" aria-checked={cycle === c} onClick={() => setCycle(c)} className={cn('rounded-lg px-5 py-2 text-sm font-semibold transition', cycle === c ? 'bg-white shadow text-slate-900' : 'text-slate-500')}>{c === 'MONTHLY' ? 'Monthly' : 'Yearly'}{c === 'YEARLY' && <span className="ml-1.5 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] text-green-700">Save more</span>}</button>)}
            </div>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((p) => {
              const price = cycle === 'MONTHLY' ? p.monthlyPrice : p.yearlyPrice;
              return (
                <TiltCard key={p.id} className={cn('lp-reveal relative flex h-full flex-col rounded-2xl border bg-white p-6', p.isDefault ? 'border-transparent shadow-2xl ring-2' : 'border-slate-200')}>
                  {p.isDefault && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: 'linear-gradient(90deg, var(--lp-from), var(--lp-to))' }}>Most popular</span>}
                  <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                  <p className="mt-1 min-h-[40px] text-sm text-slate-600">{p.description}</p>
                  <p className="mt-4"><span className="text-4xl font-extrabold text-slate-900">{money(price)}</span><span className="text-slate-500"> / {cycle === 'MONTHLY' ? 'month' : 'year'}</span></p>
                  {cycle === 'YEARLY' && yearlySave(p) > 0 && <p className="text-sm font-medium text-green-600">You save {yearlySave(p)}% vs monthly</p>}
                  <ul className="mt-5 flex-1 space-y-2 text-sm">
                    {p.modules.map((m) => <li key={m} className="flex gap-2 text-slate-700"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--lp-primary)' }} />{MODULE_INFO[m].label}</li>)}
                    <li className="flex gap-2 text-slate-700"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--lp-primary)' }} />{p.maxStudents ? `Up to ${p.maxStudents} students` : 'Unlimited students'}{p.maxStaff ? `, ${p.maxStaff} staff` : ''}</li>
                    <li className="flex gap-2 text-slate-700"><Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--lp-primary)' }} />Your logo & colours, WhatsApp, support</li>
                  </ul>
                  <Link to={`/register?plan=${p.id}`} className={cn('mt-6 block rounded-xl py-3 text-center text-sm font-semibold', p.isDefault ? 'text-white' : 'border border-slate-300 text-slate-800 hover:bg-slate-50')} style={p.isDefault ? { background: 'linear-gradient(90deg, var(--lp-from), var(--lp-to))' } : undefined}>Start {p.trialDays}-day free trial</Link>
                </TiltCard>
              );
            })}
          </div>
          <p className="lp-reveal mt-6 text-center text-sm text-slate-500">Prices in Indian Rupees. Need only one module or a custom plan? <a href="#contact" className="font-semibold" style={{ color: 'var(--lp-primary)' }}>Talk to us</a>.</p>
        </Section>
      )}

      {site.sections.faq && site.faqs.length > 0 && (
        <Section id="faq" title="Frequently asked questions" className="bg-slate-50">
          <div className="mx-auto max-w-3xl space-y-3">
            {site.faqs.map((f) => (
              <details key={f.id} className="lp-reveal group rounded-xl border border-slate-200 bg-white p-5 open:shadow-md">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-slate-900">{f.q}<ChevronDown className="h-5 w-5 shrink-0 text-slate-400 transition group-open:rotate-180" /></summary>
                <p className="mt-3 leading-relaxed text-slate-600">{f.a}</p>
              </details>
            ))}
          </div>
        </Section>
      )}

      {/* final CTA */}
      <section className="relative overflow-hidden px-4 py-20 text-center text-white sm:px-6" style={{ background: 'linear-gradient(135deg, var(--lp-from), var(--lp-to))' }}>
        <div className="lp-reveal mx-auto max-w-3xl">
          <h2 className="text-3xl font-bold sm:text-4xl">Ready to bring your institute online?</h2>
          <p className="mt-3 text-lg text-white/85">Start your {trialDays}-day free trial today. Setup takes less than 10 minutes.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/register" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 font-semibold" style={{ color: 'var(--lp-primary)' }}>{site.hero.primaryCta}<ArrowRight className="h-5 w-5" /></Link>
            <Link to="/login" className="inline-flex items-center gap-2 rounded-xl border border-white/50 px-6 py-3.5 font-semibold text-white hover:bg-white/10"><LogIn className="h-5 w-5" />Login</Link>
          </div>
        </div>
      </section>

      {site.sections.contact && (
        <Section id="contact" title="Contact us" subtitle="Questions, a demo, or custom software? We are happy to help.">
          <div className="grid gap-5 md:grid-cols-4">
            {[
              { icon: Phone, label: 'Call', value: site.contact.phone, href: telLink(site.contact.phone) },
              { icon: MessageCircle, label: 'WhatsApp', value: site.contact.whatsapp ? 'Chat with us' : '', href: wa },
              { icon: Mail, label: 'Email', value: site.contact.email, href: site.contact.email ? `mailto:${site.contact.email}` : null },
              { icon: MapPin, label: 'Office', value: site.contact.address, href: null },
            ].filter((x) => x.value).map((c) => (
              <TiltCard key={c.label} className="lp-reveal rounded-2xl border border-slate-200 bg-white p-6 text-center">
                <c.icon className="mx-auto h-8 w-8" style={{ color: 'var(--lp-primary)' }} />
                <p className="mt-3 text-sm font-medium text-slate-500">{c.label}</p>
                {c.href ? <a href={c.href} target={c.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="mt-1 block break-words font-semibold text-slate-900 hover:underline">{c.value}</a> : <p className="mt-1 font-semibold text-slate-900">{c.value}</p>}
              </TiltCard>
            ))}
          </div>
        </Section>
      )}

      <footer className="px-4 py-10 text-sm text-white/70 sm:px-6" style={{ background: 'var(--lp-dark)' }}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} {company.name}. {company.address}</p>
          <div className="flex gap-4"><Link to="/terms" className="hover:text-white">Terms</Link><Link to="/privacy" className="hover:text-white">Privacy</Link><Link to="/login" className="hover:text-white">Login</Link><Link to="/register" className="hover:text-white">Join</Link></div>
        </div>
      </footer>

      {wa && <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-2xl hover:scale-105"><MessageCircle className="h-7 w-7" /></a>}
    </div>
  );
}