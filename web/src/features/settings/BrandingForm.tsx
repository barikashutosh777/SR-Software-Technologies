import { useState } from 'react';
import { institutionApi } from '@/api/institution';
import { useAuth } from '@/auth/AuthProvider';
import { Button, ImageUpload, Input, Textarea, useToast } from '@/components/ui';
import { InstitutionLogo } from '@/components/Logo';
import { apiErrorMessage } from '@/lib/http';
import { isHexColor, safeImageUrl } from '@/lib/security';
import { applyBranding } from '@/theme/BrandingProvider';
import type { Branding, Institution } from '@/types';

const PRESETS = ['#1E3A8A', '#047857', '#7C3AED', '#B91C1C', '#0F766E', '#C2410C', '#1F2937', '#0369A1'];

export function BrandingForm({ onSaved, submitLabel = 'Save branding' }: { onSaved?: (i: Institution) => void; submitLabel?: string }) {
  const { user, updateInstitution } = useAuth();
  const toast = useToast();
  const inst = user!.institution!;
  const [b, setB] = useState<Branding>(inst.branding);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Branding>) => { const next = { ...b, ...patch }; setB(next); applyBranding(next, inst.name); };
  const valid = isHexColor(b.primaryColor) && isHexColor(b.secondaryColor);

  const save = async () => {
    setBusy(true);
    try { const r = await institutionApi.updateBranding(b); updateInstitution(r); toast.success('Branding saved. Your app now uses your colours and logo.'); onSaved?.(r); }
    catch (e) { toast.error(apiErrorMessage(e)); } finally { setBusy(false); }
  };
  const banner = safeImageUrl(b.bannerUrl);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-5">
        <ImageUpload label="Logo" value={b.logoUrl} maxMb={1} onUpload={async (f) => { const r = await institutionApi.uploadImage('logo', f); set({ logoUrl: r.url }); return r.url; }} onClear={() => set({ logoUrl: null })} hint="Square PNG with transparent background works best. Max 1 MB." />
        <ImageUpload label="Banner image" aspect="wide" value={b.bannerUrl} maxMb={3} onUpload={async (f) => { const r = await institutionApi.uploadImage('banner', f); set({ bannerUrl: r.url }); return r.url; }} onClear={() => set({ bannerUrl: null })} hint="Wide image, about 1600 x 400 px. Max 3 MB." />
        <div>
          <p className="label">Primary colour</p>
          <div className="flex flex-wrap items-center gap-2">
            {PRESETS.map((c) => <button key={c} type="button" aria-label={`Use ${c}`} onClick={() => set({ primaryColor: c })} className={`h-8 w-8 rounded-full ring-offset-2 ${b.primaryColor.toUpperCase() === c ? 'ring-2 ring-slate-800' : ''}`} style={{ background: c }} />)}
            <input type="color" aria-label="Custom primary colour" value={isHexColor(b.primaryColor) ? b.primaryColor : '#1E3A8A'} onChange={(e) => set({ primaryColor: e.target.value.toUpperCase() })} className="h-8 w-10 cursor-pointer rounded border border-slate-300" />
            <Input aria-label="Primary hex" value={b.primaryColor} maxLength={7} onChange={(e) => set({ primaryColor: e.target.value })} className="w-28" error={isHexColor(b.primaryColor) ? undefined : 'Use #RRGGBB'} />
          </div>
        </div>
        <div className="flex items-end gap-2">
          <Input label="Accent colour" value={b.secondaryColor} maxLength={7} onChange={(e) => set({ secondaryColor: e.target.value })} className="w-28" error={isHexColor(b.secondaryColor) ? undefined : 'Use #RRGGBB'} />
          <input type="color" aria-label="Accent colour picker" value={isHexColor(b.secondaryColor) ? b.secondaryColor : '#F59E0B'} onChange={(e) => set({ secondaryColor: e.target.value.toUpperCase() })} className="mb-0.5 h-9 w-10 cursor-pointer rounded border border-slate-300" />
        </div>
        <Input label="Tagline" maxLength={80} value={b.tagline ?? ''} onChange={(e) => set({ tagline: e.target.value })} placeholder="Learn. Grow. Shine." />
        <Textarea label="Receipt footer" maxLength={250} value={b.receiptFooter ?? ''} onChange={(e) => set({ receiptFooter: e.target.value })} hint="Printed at the bottom of every receipt." />
        <div className="flex justify-end"><Button onClick={save} loading={busy} disabled={!valid}>{submitLabel}</Button></div>
      </div>
      <div>
        <p className="label">Live preview</p>
        <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
          <div className="flex">
            <div className="w-36 bg-brand-dark p-3 text-white">
              <div className="flex items-center gap-2"><InstitutionLogo url={b.logoUrl} name={inst.name} className="h-8 w-8 bg-white/10" /><span className="truncate text-xs font-semibold">{inst.name}</span></div>
              {['Dashboard', 'Students', 'Collect Fee', 'Hostel'].map((x, i) => <div key={x} className={`mt-2 rounded px-2 py-1 text-[11px] ${i === 0 ? 'bg-white/15' : 'text-white/70'}`}>{x}</div>)}
            </div>
            <div className="flex-1 bg-slate-50">
              {banner ? <img src={banner} alt="" className="h-16 w-full object-cover" /> : <div className="h-16 bg-brand-light" />}
              <div className="p-3">
                <p className="text-xs font-semibold text-slate-800">Dashboard</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded bg-white p-2 text-[10px] shadow-sm"><span className="text-slate-500">Collected</span><p className="font-bold text-brand">₹ 1,24,500</p></div>
                  <div className="rounded bg-white p-2 text-[10px] shadow-sm"><span className="text-slate-500">Due</span><p className="font-bold text-accent">₹ 38,200</p></div>
                </div>
                <button type="button" className="mt-3 rounded bg-brand px-2 py-1 text-[10px] text-white">Collect fee</button>
              </div>
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">Your login page, sidebar, receipts and fee statements all use this branding.</p>
      </div>
    </div>
  );
}
