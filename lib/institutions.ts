import { platform, type Tx } from './db';
import { ApiError } from './errors';
import { dateStr, todayIst, isoDate } from './util';

/** Institutions, plans and subscription views - same JSON shape as the Java API and the web app. */
export type Inst = {
  id: string; slug: string; name: string; type: string; email: string; phone: string; address: string | null; city: string | null; state: string | null; pincode: string | null;
  status: string; setup_completed: boolean; setup_step: number; branding: Record<string, unknown>; settings: Record<string, unknown>;
  plan_id: string | null; plan_name: string; modules: string[]; is_trial: boolean; valid_until: string; max_students: number | null; max_staff: number | null; sub_notes: string | null; created_at: Date;
};
export type Plan = { id: string; name: string; description: string | null; modules: string[]; monthly_price: string; yearly_price: string; max_students: number | null; max_staff: number | null; trial_days: number; is_active: boolean; is_default: boolean };

const SELECT = 'select *, to_char(valid_until, \'YYYY-MM-DD\') as valid_until from tuitionhub.institutions';

export function subscriptionStatus(i: Inst) {
  if (i.status === 'SUSPENDED') return 'SUSPENDED';
  if (i.valid_until < isoDate(todayIst())) return 'EXPIRED';
  return i.is_trial ? 'TRIAL' : 'ACTIVE';
}

export async function find(t: Tx, id: string): Promise<Inst> {
  const r = await t.one<Inst>(`${SELECT} where id = $1`, [id]);
  if (!r) throw ApiError.notFound('Institution');
  return r;
}
export const findBySlug = (t: Tx, slug: string) => t.one<Inst>(`${SELECT} where slug = $1`, [String(slug ?? '').toLowerCase()]);
export const all = (t: Tx) => t.q<Inst>(`${SELECT} order by created_at desc`);

export const subscriptionView = (i: Inst) => ({
  planId: i.plan_id, planName: i.plan_name, modules: i.modules, isTrial: i.is_trial, validUntil: i.valid_until, status: subscriptionStatus(i),
  maxStudents: i.max_students, maxStaff: i.max_staff, notes: i.sub_notes ?? '',
});

/** Counts only - the company console cannot read client tables (see tuitionhub_part3_privacy.sql). */
export async function counts(t: Tx, id: string) {
  const r = await t.one<{ students: string; staff: string; hostels: string; beds: string; payments: string; last_activity_at: Date | null }>('select * from tuitionhub.institution_usage($1)', [id]);
  return { students: Number(r?.students ?? 0), staff: Number(r?.staff ?? 0), hostels: Number(r?.hostels ?? 0), beds: Number(r?.beds ?? 0), payments: Number(r?.payments ?? 0), lastActivityAt: r?.last_activity_at?.toISOString() };
}

export async function view(t: Tx, i: Inst, withUsage: boolean) {
  const c = await counts(t, i.id);
  const v: Record<string, unknown> = {
    id: i.id, slug: i.slug, name: i.name, type: i.type, email: i.email, phone: i.phone, address: i.address, city: i.city, state: i.state, pincode: i.pincode, status: i.status,
    setupCompleted: i.setup_completed, setupStep: i.setup_step, branding: i.branding, settings: { ...(i.settings ?? {}), hostelEnabled: i.modules.includes('HOSTEL') },
    createdAt: i.created_at.toISOString(), studentCount: c.students, subscription: subscriptionView(i),
  };
  if (i.is_trial) v.trialEndsAt = i.valid_until;
  if (withUsage) {
    const users = await t.one<{ n: string }>('select count(*) n from tuitionhub.app_users where institution_id = $1', [i.id]);
    v.usage = { students: c.students, staff: c.staff, hostels: c.hostels, beds: c.beds, payments: c.payments, users: Number(users?.n ?? 0), lastActivityAt: c.lastActivityAt };
  }
  return v;
}

export const defaultSettings = (slug: string, hostel: boolean) => ({
  hostelEnabled: hostel, hostelEndingSoonDays: 15, receiptPrefix: slug.replace(/-/g, '').slice(0, 3).toUpperCase(), teachersCanRecordPayments: false, lateFeeEnabled: false,
  staffSelfAttendance: true, unmarkedDaysAsPresent: false, weeklyOff: [0], defaultShift: { start: '09:00', end: '17:00', graceMinutes: 10 }, lateRule: { enabled: true, latesPerHalfDay: 3 }, attendanceRetentionMonths: 6,
});
export const defaultBranding = () => ({ primaryColor: '#1E3A8A', secondaryColor: '#F59E0B', tagline: '', logoUrl: null, bannerUrl: null, receiptFooter: '' });

export async function uniqueSlug(t: Tx, name: string) {
  let base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (base.length > 40) base = base.slice(0, 40).replace(/-$/, '');
  if (base.length < 3) base = 'institute';
  let slug = base, n = 1;
  while (slug === 'platform' || (await t.one('select 1 from tuitionhub.institutions where slug = $1', [slug]))) slug = `${base}-${++n}`;
  return slug;
}

export const plans = () => platform((t) => t.q<Plan>('select * from tuitionhub.plans order by monthly_price, name'));
export const plan = async (id?: string | null) => (id ? (await plans()).find((p) => p.id === id) ?? null : null);
export const publicPlans = async (trialDays: number) => (await plans()).filter((p) => p.is_active).map((p) => ({
  id: p.id, name: p.name, description: p.description, modules: p.modules, monthlyPrice: Number(p.monthly_price), yearlyPrice: Number(p.yearly_price),
  maxStudents: p.max_students, maxStaff: p.max_staff, trialDays: trialDays > 0 ? trialDays : p.trial_days, isDefault: p.is_default,
}));

export async function event(t: Tx, iid: string, type: string, description: string, by: string, amount?: number | null, months?: number | null, validUntil?: Date | string | null) {
  await t.query('insert into tuitionhub.subscription_events (institution_id, type, description, by_name, amount, months, valid_until) values ($1,$2,$3,$4,$5,$6,$7)',
    [iid, type, description.slice(0, 500), by, amount ?? null, months ?? null, validUntil == null ? null : dateStr(validUntil)]);
}
