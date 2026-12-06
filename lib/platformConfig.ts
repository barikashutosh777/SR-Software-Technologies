import defaultSite from './default-site.json';
import { platform } from './db';
import { ApiError } from './errors';
import { todayIst, isoDate } from './util';

/** Company settings and website content (platform_config table, JSON). */
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function read(key: string): Promise<J | null> {
  const r = await platform((t) => t.one<{ value: J }>('select value from tuitionhub.platform_config where key = $1', [key]));
  return r?.value ?? null;
}
export const settings = async (): Promise<J> => (await read('settings')) ?? {};
export const site = async (): Promise<J> => (await read('site')) ?? structuredClone(defaultSite as J);
export async function save(key: string, value: J, by: string) {
  await platform((t) => t.query(`insert into tuitionhub.platform_config (key, value, updated_at, updated_by) values ($1, $2::jsonb, now(), $3)
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`, [key, JSON.stringify(value), by]));
}

export const companyName = async () => (await settings()).companyName || 'SR Software Technologies';
export const defaultTrialDays = async () => { const v = Number((await settings()).defaultTrialDays); return Number.isFinite(v) ? v : 30; };
export const gstPercent = async () => Number((await settings()).gstPercent) || 0;

export async function platformInfo() {
  const s = await settings();
  return { companyName: s.companyName ?? '', supportEmail: s.supportEmail ?? '', supportPhone: s.supportPhone ?? '', announcement: s.announcement?.active ? s.announcement : null };
}

export const offerLive = (o: J) => !!o.active && (!o.validUntil || o.validUntil >= isoDate(todayIst()));
export async function findOffer(code: unknown, planId?: string | null): Promise<J | null> {
  if (typeof code !== 'string' || !code.trim()) return null;
  for (const o of (await site()).offers ?? []) {
    if (String(o.code ?? '').toUpperCase() !== code.trim().toUpperCase()) continue;
    if (!offerLive(o)) return null;
    if (planId && Array.isArray(o.planIds) && o.planIds.length && !o.planIds.includes(planId)) return null;
    return o;
  }
  return null;
}
export const invalidOffer = () => ApiError.bad('This offer code is not valid or has expired', 'offerCode', 'Invalid code');

// ---------------------------------------------------------------- website content validation (same rules as Java SiteSanitizer)
const HEX = /^#[0-9a-fA-F]{6}$/;
const ICONS = new Set(['users', 'wallet', 'calendar', 'bed', 'chart', 'shield', 'message', 'clock', 'cloud', 'smartphone', 'file', 'sparkles', 'graduation', 'headset', 'code', 'rocket', 'globe', 'zap']);
const sid = (n: J, p: string) => (typeof n?.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(n.id) ? n.id : `${p}_${Math.random().toString(36).slice(2, 10)}`);
function str(v: unknown, max: number, name: string, required = false) {
  const t = v == null ? '' : String(v).trim();
  if (required && !t) throw ApiError.bad(`${name} is required`);
  if (t.length > max) throw ApiError.bad(`${name}: maximum ${max} characters`);
  return t;
}
const bool = (v: unknown, d = true) => (typeof v === 'boolean' ? v : d);

export function cleanSite(b: J, current: J, planIds: Set<string>): J {
  b = b ?? {};
  const theme: J = { ...(current.theme ?? {}) };
  for (const [k, v] of Object.entries(b.theme ?? {})) {
    if (!['primary', 'accent', 'dark', 'text', 'gradientFrom', 'gradientTo'].includes(k)) continue;
    if (!HEX.test(String(v))) throw ApiError.bad(`Colour "${k}" must be like #4F46E5`, `theme.${k}`, 'Invalid colour');
    theme[k] = v;
  }
  const items = (list: unknown, name: string) => {
    const arr = Array.isArray(list) ? list : [];
    if (arr.length > 24) throw ApiError.bad(`${name}: up to 24 items`);
    return arr.map((x: J, i: number) => {
      const o: J = { id: sid(x, name.slice(0, 3).toLowerCase()), icon: ICONS.has(x?.icon) ? x.icon : 'sparkles', title: str(x?.title, 80, `${name} ${i + 1} title`, true), description: str(x?.description, 300, `${name} ${i + 1} description`) };
      const badge = str(x?.badge, 20, 'Badge'); if (badge) o.badge = badge;
      const price = str(x?.price, 40, 'Price'); if (price) o.price = price;
      o.active = bool(x?.active);
      return o;
    });
  };
  const codes = new Set<string>();
  const offers = (Array.isArray(b.offers) ? b.offers : []).map((o: J, i: number) => {
    if (i >= 30) throw ApiError.bad('Up to 30 offers');
    const code = str(o?.code, 20, `Offer ${i + 1} code`, true).toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw ApiError.bad(`Offer ${i + 1}: code must be 3-20 letters/digits`, `offers.${i}.code`, 'Invalid');
    if (codes.has(code)) throw ApiError.bad(`Offer code ${code} is used twice`); codes.add(code);
    const pct = Number(o?.discountPercent ?? 0), days = Number(o?.extraFreeDays ?? 0);
    if (!(pct >= 0 && pct <= 90)) throw ApiError.bad(`Offer ${code}: discount must be 0 - 90%`);
    if (!(Number.isInteger(days) && days >= 0 && days <= 365)) throw ApiError.bad(`Offer ${code}: extra free days must be 0 - 365`);
    if (pct === 0 && days === 0) throw ApiError.bad(`Offer ${code}: give a discount or extra free days`);
    const until = typeof o?.validUntil === 'string' ? o.validUntil.trim() : '';
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw ApiError.bad(`Offer ${code}: invalid date`);
    return { id: sid(o, 'off'), title: str(o?.title, 80, `Offer ${code} title`, true), description: str(o?.description, 300, 'Offer description'), code, discountPercent: pct, extraFreeDays: days,
      validUntil: until || null, active: bool(o?.active), highlight: bool(o?.highlight, false), planIds: (Array.isArray(o?.planIds) ? o.planIds : []).filter((p: string) => planIds.has(p)) };
  });
  const p = b.payment ?? {};
  const upi = str(p.upiId, 64, 'UPI ID');
  if (upi && !/^[\w.-]{2,64}@[a-zA-Z][\w.-]{1,63}$/.test(upi)) throw ApiError.bad('UPI ID looks wrong (example: name@okhdfcbank)', 'payment.upiId', 'Invalid UPI ID');
  const ifsc = str(p.ifsc, 11, 'IFSC').toUpperCase();
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc) && !/^X+0X+$/.test(ifsc)) throw ApiError.bad('IFSC looks wrong (example: HDFC0001234)', 'payment.ifsc', 'Invalid IFSC');
  const h = b.hero ?? {}, a = b.about ?? {}, c = b.contact ?? {};
  return {
    theme,
    announcement: { active: bool(b.announcement?.active, false), text: str(b.announcement?.text, 200, 'Announcement') },
    hero: { badge: str(h.badge, 80, 'Hero badge'), title: str(h.title, 120, 'Hero title', true), highlight: str(h.highlight, 60, 'Highlighted words'), subtitle: str(h.subtitle, 400, 'Hero subtitle'),
      primaryCta: str(h.primaryCta, 30, 'Main button', true), secondaryCta: str(h.secondaryCta, 30, 'Second button'),
      stats: (Array.isArray(h.stats) ? h.stats : []).slice(0, 4).map((s: J) => ({ value: str(s?.value, 20, 'Stat value'), label: str(s?.label, 40, 'Stat label') })).filter((s: J) => s.value) },
    about: { title: str(a.title, 100, 'About title'), body: str(a.body, 1200, 'About text'), points: (Array.isArray(a.points) ? a.points : []).slice(0, 8).map((x: unknown) => str(x, 120, 'About point')).filter(Boolean) },
    servicesTitle: str(b.servicesTitle, 80, 'Services title'), servicesSubtitle: str(b.servicesSubtitle, 200, 'Services subtitle'), services: items(b.services, 'Service'),
    featuresTitle: str(b.featuresTitle, 80, 'Features title'), featuresSubtitle: str(b.featuresSubtitle, 200, 'Features subtitle'), features: items(b.features, 'Feature'),
    pricingTitle: str(b.pricingTitle, 80, 'Pricing title'), pricingSubtitle: str(b.pricingSubtitle, 200, 'Pricing subtitle'), offers,
    faqs: (Array.isArray(b.faqs) ? b.faqs : []).slice(0, 30).map((f: J, i: number) => ({ id: sid(f, 'faq'), q: str(f?.q, 200, `Question ${i + 1}`, true), a: str(f?.a, 800, `Answer ${i + 1}`, true) })),
    contact: { phone: str(c.phone, 20, 'Phone'), whatsapp: str(c.whatsapp, 15, 'WhatsApp').replace(/[^\d+]/g, ''), email: str(c.email, 120, 'Email'), address: str(c.address, 200, 'Address'), hours: str(c.hours, 80, 'Hours') },
    sections: Object.fromEntries(['services', 'features', 'pricing', 'offers', 'faq', 'contact'].map((k) => [k, bool(b.sections?.[k])])),
    payment: { upiId: upi, payeeName: str(p.payeeName, 80, 'Payee name'), bankName: str(p.bankName, 80, 'Bank name'), accountName: str(p.accountName, 80, 'Account name'),
      accountNumber: str(p.accountNumber, 30, 'Account number'), ifsc, instructions: str(p.instructions, 500, 'Payment instructions') },
  };
}
