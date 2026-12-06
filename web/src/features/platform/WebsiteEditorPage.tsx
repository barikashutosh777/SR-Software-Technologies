import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, Plus, RotateCcw, Save, Sparkles, Trash2 } from 'lucide-react';
import { ownerApi } from '@/api/billing';
import { platformApi } from '@/api/platform';
import { Badge, Button, Card, DatePicker, Input, PageHeader, Select, Spinner, Tabs, Textarea, useToast } from '@/components/ui';
import { SITE_ICONS, SITE_ICON_NAMES } from '@/features/landing/siteIcons';
import { apiErrorMessage } from '@/lib/http';
import { fmtDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SiteContent, SiteItem, SiteOffer, SiteTheme } from '@/types';

type Tab = 'look' | 'offers' | 'features' | 'services' | 'faq' | 'contact';
const PRESETS: { name: string; t: SiteTheme }[] = [
  { name: 'Indigo & pink', t: { primary: '#4F46E5', accent: '#F59E0B', dark: '#0B1026', text: '#0F172A', gradientFrom: '#6366F1', gradientTo: '#EC4899' } },
  { name: 'Ocean', t: { primary: '#0369A1', accent: '#22D3EE', dark: '#04131F', text: '#0F172A', gradientFrom: '#0EA5E9', gradientTo: '#14B8A6' } },
  { name: 'Emerald', t: { primary: '#047857', accent: '#FBBF24', dark: '#03140F', text: '#0F172A', gradientFrom: '#10B981', gradientTo: '#84CC16' } },
  { name: 'Sunset', t: { primary: '#C2410C', accent: '#FACC15', dark: '#1C0A05', text: '#1C1917', gradientFrom: '#F97316', gradientTo: '#E11D48' } },
  { name: 'Royal', t: { primary: '#6D28D9', accent: '#F472B6', dark: '#12051F', text: '#0F172A', gradientFrom: '#8B5CF6', gradientTo: '#3B82F6' } },
];
const COLOR_LABEL: Record<keyof SiteTheme, string> = { primary: 'Main colour (buttons, links)', accent: 'Accent (badges, highlights)', dark: 'Dark background (hero, footer)', text: 'Text colour', gradientFrom: 'Gradient start', gradientTo: 'Gradient end' };
const uidLocal = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
const move = <T,>(list: T[], i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= list.length) return list; const c = [...list]; [c[i], c[j]] = [c[j]!, c[i]!]; return c; };

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ok = /^#[0-9a-fA-F]{6}$/.test(value);
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} value={ok ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-10 w-12 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
        <input className={cn('input w-28 font-mono uppercase', !ok && 'border-red-500')} maxLength={7} value={value} onChange={(e) => onChange(e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`)} aria-label={`${label} hex`} />
      </div>
    </div>
  );
}

function ItemsEditor({ items, onChange, withPrice, kind }: { items: SiteItem[]; onChange: (v: SiteItem[]) => void; withPrice?: boolean; kind: string }) {
  const set = (i: number, p: Partial<SiteItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="space-y-3">
      {items.map((it, i) => {
        const Icon = SITE_ICONS[it.icon] ?? Sparkles;
        return (
          <div key={it.id} className={cn('rounded-xl border p-3', it.active ? 'border-slate-200' : 'border-dashed border-slate-300 bg-slate-50 opacity-75')}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-pink-500 text-white"><Icon className="h-5 w-5" /></div>
              <div className="grid min-w-[240px] flex-1 gap-2 sm:grid-cols-6">
                <Input aria-label="Title" wrapClass="sm:col-span-3" placeholder="Title" maxLength={80} value={it.title} onChange={(e) => set(i, { title: e.target.value })} />
                <Select aria-label="Icon" wrapClass="sm:col-span-1" value={it.icon} onChange={(e) => set(i, { icon: e.target.value as SiteItem['icon'] })} options={SITE_ICON_NAMES.map((n) => ({ value: n, label: n }))} />
                <Input aria-label="Badge" wrapClass="sm:col-span-2" placeholder="Badge (e.g. New)" maxLength={20} value={it.badge ?? ''} onChange={(e) => set(i, { badge: e.target.value })} />
                <Textarea aria-label="Description" wrapClass={withPrice ? 'sm:col-span-4' : 'sm:col-span-6'} rows={2} placeholder="Short description" maxLength={300} value={it.description} onChange={(e) => set(i, { description: e.target.value })} />
                {withPrice && <Input aria-label="Price" wrapClass="sm:col-span-2" placeholder="Price text (e.g. From ₹799 / month)" maxLength={40} value={it.price ?? ''} onChange={(e) => set(i, { price: e.target.value })} />}
              </div>
              <div className="flex gap-0.5">
                <Button size="sm" variant="ghost" aria-label="Move up" onClick={() => onChange(move(items, i, -1))} disabled={i === 0}><ArrowUp className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="ghost" aria-label="Move down" onClick={() => onChange(move(items, i, 1))} disabled={i === items.length - 1}><ArrowDown className="h-3.5 w-3.5" /></Button>
                <Button size="sm" variant="ghost" aria-label={it.active ? 'Hide' : 'Show'} title={it.active ? 'Hide on website' : 'Show on website'} onClick={() => set(i, { active: !it.active })}>{it.active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</Button>
                <Button size="sm" variant="ghost" className="text-red-600" aria-label="Delete" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          </div>
        );
      })}
      {items.length < 24 && <Button variant="secondary" onClick={() => onChange([...items, { id: uidLocal(kind), icon: 'sparkles', title: '', description: '', badge: 'New', active: true }])}><Plus className="h-4 w-4" />Add {kind}</Button>}
    </div>
  );
}

function Field({ children, title, hint }: { children: ReactNode; title: string; hint?: string }) {
  return <Card title={title}><div className="space-y-3 p-4">{hint && <p className="text-sm text-slate-500">{hint}</p>}{children}</div></Card>;
}

/** The app owner manages the whole public website here: colours, text, offers, feature sections, services, FAQ and payment details. */
export function WebsiteEditorPage() {
  const qc = useQueryClient(); const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['ownerSite'], queryFn: ownerApi.site });
  const { data: plans } = useQuery({ queryKey: ['plans'], queryFn: platformApi.plans });
  const [s, setS] = useState<SiteContent | null>(null);
  const [tab, setTab] = useState<Tab>('look');
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data && !dirty) setS(data); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  const save = useMutation({ mutationFn: () => ownerApi.saveSite(s!), onSuccess: (r) => { setS(r); setDirty(false); qc.setQueryData(['ownerSite'], r); qc.invalidateQueries({ queryKey: ['publicSite'] }); toast.success('Website updated. Changes are live now.'); }, onError: (e) => toast.error(apiErrorMessage(e)) });
  if (isLoading || !s) return <Spinner />;
  const up = (p: Partial<SiteContent>) => { setS({ ...s, ...p }); setDirty(true); };
  const setOffer = (i: number, p: Partial<SiteOffer>) => up({ offers: s.offers.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader title="Website & offers" subtitle="Everything visitors see on your company home page. Changes go live as soon as you save."
        actions={<>
          <a href="/" target="_blank" rel="noopener"><Button variant="secondary"><ExternalLink className="h-4 w-4" />Open website</Button></a>
          {dirty && <Button variant="ghost" onClick={() => { setS(data!); setDirty(false); }}><RotateCcw className="h-4 w-4" />Discard</Button>}
          <Button disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" />Save & publish</Button>
        </>} />
      {s.updatedAt && <p className="-mt-3 mb-4 text-xs text-slate-500">Last published {fmtDateTime(s.updatedAt)} by {s.updatedBy}{dirty && <b className="ml-2 text-amber-600">· unsaved changes</b>}</p>}
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'look', label: 'Colours & main text' }, { value: 'offers', label: 'Offers', count: s.offers.filter((o) => o.active).length },
        { value: 'features', label: 'Feature sections', count: s.features.length }, { value: 'services', label: 'Services & charges', count: s.services.length },
        { value: 'faq', label: 'FAQ', count: s.faqs.length }, { value: 'contact', label: 'Contact & payment details' },
      ]} />

      {tab === 'look' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            <Field title="Colours" hint="Pick a ready theme or set each colour.">
              <div className="flex flex-wrap gap-2">{PRESETS.map((p) => <button key={p.name} onClick={() => up({ theme: p.t })} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm hover:bg-slate-50"><span className="h-4 w-8 rounded" style={{ background: `linear-gradient(90deg, ${p.t.gradientFrom}, ${p.t.gradientTo})` }} />{p.name}</button>)}</div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(COLOR_LABEL) as (keyof SiteTheme)[]).map((k) => <ColorField key={k} label={COLOR_LABEL[k]} value={s.theme[k]} onChange={(v) => up({ theme: { ...s.theme, [k]: v } })} />)}</div>
            </Field>
            <Field title="Top announcement bar">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.announcement.active} onChange={(e) => up({ announcement: { ...s.announcement, active: e.target.checked } })} />Show the bar</label>
              <Input aria-label="Announcement text" maxLength={200} value={s.announcement.text} onChange={(e) => up({ announcement: { ...s.announcement, text: e.target.value } })} placeholder="e.g. New: WhatsApp reminders for parents" />
            </Field>
            <Field title="Hero (first screen)">
              <Input label="Small badge" maxLength={80} value={s.hero.badge} onChange={(e) => up({ hero: { ...s.hero, badge: e.target.value } })} />
              <div className="grid gap-3 sm:grid-cols-2"><Input label="Headline" required maxLength={120} value={s.hero.title} onChange={(e) => up({ hero: { ...s.hero, title: e.target.value } })} /><Input label="Highlighted words (gradient)" maxLength={60} value={s.hero.highlight} onChange={(e) => up({ hero: { ...s.hero, highlight: e.target.value } })} /></div>
              <Textarea label="Sub-heading" maxLength={400} value={s.hero.subtitle} onChange={(e) => up({ hero: { ...s.hero, subtitle: e.target.value } })} />
              <div className="grid gap-3 sm:grid-cols-2"><Input label="Main button text" required maxLength={30} value={s.hero.primaryCta} onChange={(e) => up({ hero: { ...s.hero, primaryCta: e.target.value } })} /><Input label="Second button text" maxLength={30} value={s.hero.secondaryCta} onChange={(e) => up({ hero: { ...s.hero, secondaryCta: e.target.value } })} /></div>
              <p className="label">Numbers under the buttons (up to 4)</p>
              {s.hero.stats.map((st, i) => <div key={i} className="flex gap-2"><Input aria-label="Value" wrapClass="w-32" maxLength={20} value={st.value} onChange={(e) => up({ hero: { ...s.hero, stats: s.hero.stats.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) } })} /><Input aria-label="Label" wrapClass="flex-1" maxLength={40} value={st.label} onChange={(e) => up({ hero: { ...s.hero, stats: s.hero.stats.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) } })} /><Button variant="ghost" aria-label="Remove" onClick={() => up({ hero: { ...s.hero, stats: s.hero.stats.filter((_, j) => j !== i) } })}><Trash2 className="h-4 w-4" /></Button></div>)}
              {s.hero.stats.length < 4 && <Button size="sm" variant="ghost" onClick={() => up({ hero: { ...s.hero, stats: [...s.hero.stats, { value: '', label: '' }] } })}><Plus className="h-3.5 w-3.5" />Add number</Button>}
            </Field>
            <Field title="About the company">
              <Input label="Title" maxLength={100} value={s.about.title} onChange={(e) => up({ about: { ...s.about, title: e.target.value } })} />
              <Textarea label="Text" rows={4} maxLength={1200} value={s.about.body} onChange={(e) => up({ about: { ...s.about, body: e.target.value } })} />
              <Textarea label="Key points (one per line)" rows={4} value={s.about.points.join('\n')} onChange={(e) => up({ about: { ...s.about, points: e.target.value.split('\n').slice(0, 8) } })} />
            </Field>
            <Field title="Section titles">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label="Features title" maxLength={80} value={s.featuresTitle} onChange={(e) => up({ featuresTitle: e.target.value })} /><Input label="Features sub-title" maxLength={200} value={s.featuresSubtitle} onChange={(e) => up({ featuresSubtitle: e.target.value })} />
                <Input label="Services title" maxLength={80} value={s.servicesTitle} onChange={(e) => up({ servicesTitle: e.target.value })} /><Input label="Services sub-title" maxLength={200} value={s.servicesSubtitle} onChange={(e) => up({ servicesSubtitle: e.target.value })} />
                <Input label="Pricing title" maxLength={80} value={s.pricingTitle} onChange={(e) => up({ pricingTitle: e.target.value })} /><Input label="Pricing sub-title" maxLength={200} value={s.pricingSubtitle} onChange={(e) => up({ pricingSubtitle: e.target.value })} />
              </div>
            </Field>
            <Field title="Show or hide sections">
              <div className="flex flex-wrap gap-4">{(Object.keys(s.sections) as (keyof SiteContent['sections'])[]).map((k) => <label key={k} className="flex items-center gap-2 text-sm capitalize"><input type="checkbox" checked={s.sections[k]} onChange={(e) => up({ sections: { ...s.sections, [k]: e.target.checked } })} />{k === 'faq' ? 'FAQ' : k}</label>)}</div>
              <p className="text-xs text-slate-500">Plans and prices come from Plans & Modules. Only active plans are shown.</p>
            </Field>
          </div>
          <div className="xl:sticky xl:top-4 xl:h-fit">
            <Card title="Live preview">
              <div className="overflow-hidden rounded-b-xl">
                <div className="p-5 text-white" style={{ background: s.theme.dark }}>
                  {s.announcement.active && <p className="-mx-5 -mt-5 mb-4 px-3 py-1.5 text-center text-[11px]" style={{ background: `linear-gradient(90deg, ${s.theme.gradientFrom}, ${s.theme.gradientTo})` }}>{s.announcement.text}</p>}
                  {s.hero.badge && <span className="rounded-full border border-white/20 px-2 py-0.5 text-[10px]">{s.hero.badge}</span>}
                  <p className="mt-3 text-2xl font-extrabold leading-tight">{s.hero.title} <span style={{ backgroundImage: `linear-gradient(90deg, ${s.theme.gradientFrom}, ${s.theme.gradientTo})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>{s.hero.highlight}</span></p>
                  <p className="mt-2 line-clamp-3 text-xs text-white/70">{s.hero.subtitle}</p>
                  <div className="mt-4 flex gap-2"><span className="rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: `linear-gradient(90deg, ${s.theme.gradientFrom}, ${s.theme.gradientTo})` }}>{s.hero.primaryCta}</span>{s.hero.secondaryCta && <span className="rounded-lg border border-white/30 px-3 py-1.5 text-xs">{s.hero.secondaryCta}</span>}</div>
                </div>
                <div className="space-y-2 bg-white p-4">
                  {s.features.filter((f) => f.active).slice(0, 3).map((f) => { const I = SITE_ICONS[f.icon] ?? Sparkles; return <div key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-100 p-2" style={{ color: s.theme.text }}><span className="flex h-7 w-7 items-center justify-center rounded-lg text-white" style={{ background: `linear-gradient(135deg, ${s.theme.gradientFrom}, ${s.theme.gradientTo})` }}><I className="h-3.5 w-3.5" /></span><span className="text-xs font-semibold">{f.title}</span>{f.badge && <span className="ml-auto rounded-full px-1.5 text-[9px] font-bold text-white" style={{ background: s.theme.accent }}>{f.badge}</span>}</div>; })}
                  <span className="inline-block rounded-lg px-3 py-1.5 text-xs font-semibold text-white" style={{ background: s.theme.primary }}>Main colour button</span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'offers' && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Offers show on the website with a live countdown. Institutions use the code when they <b>join</b> (extra free days) or when they <b>pay</b> (discount). An expired or hidden offer stops working.</p>
          {s.offers.map((o, i) => {
            const expired = !!o.validUntil && o.validUntil < today;
            return (
              <Card key={o.id} className={cn(!o.active && 'opacity-70')}>
                <div className="grid gap-3 p-4 md:grid-cols-6">
                  <div className="flex flex-wrap items-center gap-2 md:col-span-6">
                    <Badge tone={!o.active ? 'slate' : expired ? 'red' : 'green'}>{!o.active ? 'Hidden' : expired ? 'Expired' : 'Live'}</Badge>
                    {o.highlight && <Badge tone="purple">Highlighted</Badge>}
                    <div className="flex-1" />
                    <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={o.active} onChange={(e) => setOffer(i, { active: e.target.checked })} />Active</label>
                    <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={o.highlight} onChange={(e) => setOffer(i, { highlight: e.target.checked })} />Highlight</label>
                    <Button size="sm" variant="ghost" className="text-red-600" aria-label="Delete offer" onClick={() => up({ offers: s.offers.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  <Input label="Title" wrapClass="md:col-span-3" maxLength={80} value={o.title} onChange={(e) => setOffer(i, { title: e.target.value })} />
                  <Input label="Code" wrapClass="md:col-span-1" maxLength={20} className="font-mono uppercase" value={o.code} onChange={(e) => setOffer(i, { code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
                  <Input label="Discount %" type="number" min={0} max={90} wrapClass="md:col-span-1" value={o.discountPercent} onChange={(e) => setOffer(i, { discountPercent: Number(e.target.value) })} />
                  <Input label="Extra free days" type="number" min={0} max={365} wrapClass="md:col-span-1" value={o.extraFreeDays} onChange={(e) => setOffer(i, { extraFreeDays: Number(e.target.value) })} />
                  <Textarea label="Description" wrapClass="md:col-span-4" rows={2} maxLength={300} value={o.description} onChange={(e) => setOffer(i, { description: e.target.value })} />
                  <div className="md:col-span-2"><DatePicker label="Valid until (optional)" value={o.validUntil ?? ''} onChange={(d) => setOffer(i, { validUntil: d })} />{o.validUntil && <button className="mt-1 text-xs text-slate-500 hover:underline" onClick={() => setOffer(i, { validUntil: null })}>No end date</button>}</div>
                  <div className="md:col-span-6"><p className="label">Works for plans</p><div className="flex flex-wrap gap-1.5"><button onClick={() => setOffer(i, { planIds: [] })} className={cn('rounded-full px-3 py-1 text-xs ring-1', !o.planIds.length ? 'bg-brand text-white ring-brand' : 'ring-slate-300')}>All plans</button>{(plans ?? []).filter((p) => p.isActive).map((p) => <button key={p.id} onClick={() => setOffer(i, { planIds: o.planIds.includes(p.id) ? o.planIds.filter((x) => x !== p.id) : [...o.planIds, p.id] })} className={cn('rounded-full px-3 py-1 text-xs ring-1', o.planIds.includes(p.id) ? 'bg-brand text-white ring-brand' : 'ring-slate-300')}>{p.name}</button>)}</div></div>
                </div>
              </Card>
            );
          })}
          <Button onClick={() => up({ offers: [...s.offers, { id: uidLocal('off'), title: 'New offer', description: '', code: 'NEWCODE', discountPercent: 10, extraFreeDays: 0, validUntil: null, active: true, highlight: false, planIds: [] }] })}><Plus className="h-4 w-4" />Add offer</Button>
        </div>
      )}

      {tab === 'features' && <ItemsEditor kind="feature" items={s.features} onChange={(features) => up({ features })} />}
      {tab === 'services' && <ItemsEditor kind="service" withPrice items={s.services} onChange={(services) => up({ services })} />}

      {tab === 'faq' && (
        <div className="space-y-3">
          {s.faqs.map((f, i) => (
            <Card key={f.id}><div className="flex gap-2 p-3"><div className="flex-1 space-y-2"><Input aria-label="Question" placeholder="Question" maxLength={200} value={f.q} onChange={(e) => up({ faqs: s.faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} /><Textarea aria-label="Answer" placeholder="Answer" rows={2} maxLength={800} value={f.a} onChange={(e) => up({ faqs: s.faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} /></div>
              <div className="flex flex-col"><Button size="sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => up({ faqs: move(s.faqs, i, -1) })}><ArrowUp className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" aria-label="Move down" disabled={i === s.faqs.length - 1} onClick={() => up({ faqs: move(s.faqs, i, 1) })}><ArrowDown className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="text-red-600" aria-label="Delete" onClick={() => up({ faqs: s.faqs.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button></div></div></Card>
          ))}
          <Button variant="secondary" onClick={() => up({ faqs: [...s.faqs, { id: uidLocal('faq'), q: '', a: '' }] })}><Plus className="h-4 w-4" />Add question</Button>
        </div>
      )}

      {tab === 'contact' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Field title="Contact details on the website">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Phone" maxLength={20} value={s.contact.phone} onChange={(e) => up({ contact: { ...s.contact, phone: e.target.value } })} />
              <Input label="WhatsApp number" maxLength={15} value={s.contact.whatsapp} onChange={(e) => up({ contact: { ...s.contact, whatsapp: e.target.value.replace(/[^\d+]/g, '') } })} hint="Shown as the green chat button" />
              <Input label="Email" type="email" maxLength={120} wrapClass="sm:col-span-2" value={s.contact.email} onChange={(e) => up({ contact: { ...s.contact, email: e.target.value } })} />
              <Textarea label="Office address" wrapClass="sm:col-span-2" maxLength={200} value={s.contact.address} onChange={(e) => up({ contact: { ...s.contact, address: e.target.value } })} />
              <Input label="Working hours" wrapClass="sm:col-span-2" maxLength={80} value={s.contact.hours} onChange={(e) => up({ contact: { ...s.contact, hours: e.target.value } })} />
            </div>
          </Field>
          <Field title="Where institutions pay you" hint="Shown only inside the app, in the payment popup. Never on the public website.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="UPI ID" maxLength={64} value={s.payment.upiId} onChange={(e) => up({ payment: { ...s.payment, upiId: e.target.value.trim() } })} placeholder="yourname@okhdfcbank" hint="A QR code with the exact amount is made from this" />
              <Input label="Payee name" maxLength={80} value={s.payment.payeeName} onChange={(e) => up({ payment: { ...s.payment, payeeName: e.target.value } })} />
              <Input label="Bank name" maxLength={80} value={s.payment.bankName} onChange={(e) => up({ payment: { ...s.payment, bankName: e.target.value } })} />
              <Input label="Account name" maxLength={80} value={s.payment.accountName} onChange={(e) => up({ payment: { ...s.payment, accountName: e.target.value } })} />
              <Input label="Account number" maxLength={30} value={s.payment.accountNumber} onChange={(e) => up({ payment: { ...s.payment, accountNumber: e.target.value.replace(/\s/g, '') } })} />
              <Input label="IFSC" maxLength={11} value={s.payment.ifsc} onChange={(e) => up({ payment: { ...s.payment, ifsc: e.target.value.toUpperCase() } })} />
              <Textarea label="Instructions" wrapClass="sm:col-span-2" maxLength={500} value={s.payment.instructions} onChange={(e) => up({ payment: { ...s.payment, instructions: e.target.value } })} />
            </div>
          </Field>
        </div>
      )}
    </div>
  );
}
