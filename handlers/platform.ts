import { audit } from '@/lib/audit';
import { ensureKey } from '@/lib/crypto';
import { platform, textArray } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import * as inst from '@/lib/institutions';
import { log, mask } from '@/lib/log';
import { normalize } from '@/lib/otp';
import * as pc from '@/lib/platformConfig';
import { MODULES, withDependencies } from '@/lib/roles';
import { requirePerm, route } from '@/lib/router';
import { revokeInstitution } from '@/lib/session';
import { type UserRow } from '@/lib/users';
import { addDays, addMonths, blank, EMAIL_RE, isoDate, lower, parseDate, r2, todayIst, trim, uuid } from '@/lib/util';
import { createLink } from './auth';

/** App owner console: institutions, subscriptions, plans, settings, website. Counts only - never client data. */
const one = (id: string) => platform((t) => inst.find(t, id));
const view = (i: inst.Inst, usage: boolean) => platform((t) => inst.view(t, i, usage));
const TYPES = ['TUITION', 'COACHING', 'SCHOOL', 'COLLEGE'];

route('GET', '/platform/dashboard', async (c) => {
  requirePerm(c, 'PLATFORM_VIEW');
  const list = await platform((t) => inst.all(t));
  const soon = isoDate(addDays(todayIst(), 15));
  const st = list.map((i) => inst.subscriptionStatus(i));
  const price = new Map((await inst.plans()).map((p) => [p.id, Number(p.monthly_price)]));
  let students = 0, staff = 0;
  for (const i of list) { const k = await platform((t) => inst.counts(t, i.id)); students += k.students; staff += k.staff; }
  const cnt = (s: string) => st.filter((x) => x === s).length;
  const signups = [];
  const now = todayIst();
  for (let k = 5; k >= 0; k--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, 1));
    const n = list.filter((i) => { const cd = new Date(i.created_at.getTime() + 5.5 * 3600_000); return cd.getUTCFullYear() === d.getUTCFullYear() && cd.getUTCMonth() === d.getUTCMonth(); }).length;
    signups.push({ month: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), count: n });
  }
  return {
    totals: { institutions: list.length, active: cnt('ACTIVE'), trial: cnt('TRIAL'), expired: cnt('EXPIRED'), suspended: cnt('SUSPENDED'),
      expiringSoon: list.filter((i, n) => ['ACTIVE', 'TRIAL'].includes(st[n]) && i.valid_until <= soon).length, students, staff },
    estimatedMrr: r2(list.filter((_, n) => st[n] === 'ACTIVE').reduce((a, i) => a + (i.plan_id ? price.get(i.plan_id) ?? 0 : 0), 0)),
    moduleAdoption: MODULES.map((m) => ({ module: m, count: list.filter((i) => i.modules.includes(m)).length })),
    recentSignups: await Promise.all(list.slice(0, 5).map((i) => view(i, false))),
    expiring: await Promise.all(list.filter((i, n) => st[n] !== 'SUSPENDED' && i.valid_until <= soon).sort((a, b) => a.valid_until.localeCompare(b.valid_until)).map((i) => view(i, false))),
    monthlySignups: signups,
  };
});

route('GET', '/platform/institutions', async (c) => {
  requirePerm(c, 'PLATFORM_VIEW');
  const q = lower(c.query.get('q')), status = c.query.get('status'), module = c.query.get('module');
  const list = (await platform((t) => inst.all(t)))
    .filter((i) => !status || inst.subscriptionStatus(i) === status)
    .filter((i) => !module || i.modules.includes(module))
    .filter((i) => !q || `${i.name} ${i.slug} ${i.email} ${i.city ?? ''}`.toLowerCase().includes(q));
  return Promise.all(list.map((i) => view(i, true)));
});

route('GET', '/platform/institutions/:id', async (c) => { requirePerm(c, 'PLATFORM_VIEW'); return view(await one(c.params.id), true); });

route('POST', '/platform/institutions', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), b = c.body;
  const e = ApiError.bad('Please fix the highlighted fields');
  const name = trim(b.name, 120), owner = trim(b.ownerName, 80), email = lower(b.ownerEmail);
  if (!name || name.length < 2) e.field('name', 'Required');
  if (!owner || owner.length < 2) e.field('ownerName', 'Required');
  if (!EMAIL_RE.test(email)) e.field('ownerEmail', 'Valid email required');
  if (Object.keys(e.errors).length) throw e;
  const type = TYPES.includes(b.type) ? b.type : 'TUITION';
  const phone = normalize(b.ownerPhone);
  const plans = await inst.plans();
  const plan = plans.find((p) => p.id === b.planId) ?? plans.find((p) => p.is_default);
  if (!plan) throw ApiError.bad('Choose a plan');
  const days = b.trialDays == null ? plan.trial_days : Math.max(0, Math.min(365, Number(b.trialDays) || 0));
  const until = isoDate(addDays(todayIst(), days));
  const iid = uuid(), uid = uuid();
  await platform(async (t) => {
    const slug = await inst.uniqueSlug(t, name!);
    await t.query(`insert into tuitionhub.institutions (id, slug, name, type, email, phone, city, status, branding, settings, plan_id, plan_name, modules, is_trial, valid_until, max_students, max_staff)
      values ($1,$2,$3,$4,$5,$6,$7,'ACTIVE',$8::jsonb,$9::jsonb,$10,$11,$12::text[],true,$13,$14,$15)`,
      [iid, slug, name, type, email, phone, trim(b.city, 80), JSON.stringify(inst.defaultBranding()), JSON.stringify(inst.defaultSettings(slug, plan.modules.includes('HOSTEL'))), plan.id, plan.name, textArray(plan.modules), until, plan.max_students, plan.max_staff]);
    await t.query("insert into tuitionhub.app_users (id, institution_id, name, email, phone, roles, status) values ($1,$2,$3,$4,$5,'{INSTITUTION_ADMIN,TEACHER}','INVITED')", [uid, iid, owner, email, phone]);
    await inst.event(t, iid, 'CREATED', `Created by ${me.name} on ${plan.name} with ${days} days free`, me.name, null, null, until);
  });
  log.info(`OWNER: ${mask.id(me.userId)} created institution ${mask.id(iid)} on plan ${plan.name} (${days} days free)`);
  await ensureKey(iid);
  const link = await createLink(uid, 'INVITE', me.userId);
  await audit(null, me.userId, me.name, 'CREATE', 'Institution', iid, `Institution created: ${name}`, c.ip);
  return { institution: await view(await one(iid), true), inviteLink: link };
});

route('PUT', '/platform/institutions/:id', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), id = c.params.id, b = c.body;
  const i = await one(id);
  const s = (v: unknown, d: string | null) => (v == null ? d ?? '' : String(v));
  const name = trim(s(b.name, i.name), 120)!;
  if (name.length < 2) throw ApiError.bad('Name is required', 'name', 'Required');
  const email = lower(s(b.email, i.email));
  if (!EMAIL_RE.test(email)) throw ApiError.bad('Valid email required', 'email', 'Invalid');
  const phone = blank(b.phone) ? i.phone : normalize(b.phone);
  await platform(async (t) => {
    await t.query('update tuitionhub.institutions set name=$1, type=$2, email=$3, phone=$4, address=$5, city=$6, state=$7, pincode=$8, updated_at=now() where id=$9',
      [name, TYPES.includes(b.type) ? b.type : i.type, email, phone, trim(s(b.address, i.address), 200), trim(s(b.city, i.city), 80), trim(s(b.state, i.state), 80), trim(s(b.pincode, i.pincode), 10), id]);
    await inst.event(t, id, 'NOTE', `Institution profile edited by ${me.name}`, me.name);
  });
  await audit(id, me.userId, me.name, 'UPDATE', 'Institution', id, 'Profile edited by app owner', c.ip);
  return view(await one(id), true);
});

route('PATCH', '/platform/institutions/:id/status', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), id = c.params.id, b = c.body;
  if (!['ACTIVE', 'SUSPENDED'].includes(b.status)) throw ApiError.bad('Invalid status');
  if (blank(b.reason)) throw ApiError.bad('Reason is required', 'reason', 'Required');
  await one(id);
  const reason = trim(b.reason, 300)!;
  await platform(async (t) => {
    await t.query('update tuitionhub.institutions set status = $1, updated_at = now() where id = $2', [b.status, id]);
    await inst.event(t, id, b.status === 'ACTIVE' ? 'ACTIVATED' : 'SUSPENDED', `${b.status === 'ACTIVE' ? 'Activated' : 'Deactivated'}: ${reason}`, me.name);
  });
  if (b.status === 'SUSPENDED') await revokeInstitution(id);
  log.info(`OWNER: ${mask.id(me.userId)} set institution ${mask.id(id)} to ${b.status}`);
  await audit(id, me.userId, me.name, 'UPDATE', 'Institution', id, `Status set to ${b.status}: ${reason}`, c.ip);
  return view(await one(id), true);
});

route('PUT', '/platform/institutions/:id/subscription', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), id = c.params.id, b = c.body;
  const before = await one(id);
  const mods = withDependencies(b.modules);
  const until = parseDate(b.validUntil);
  if (!until) throw ApiError.bad('Valid until date is required', 'validUntil', 'Required');
  const plan = await inst.plan(b.planId);
  const same = (a: string[], x: string[]) => [...a].sort().join() === [...x].sort().join();
  const planName = !plan ? 'Custom' : same(plan.modules, mods) ? plan.name : `${plan.name} (custom)`;
  const trial = b.isTrial === true;
  const changes: string[] = [];
  if (before.plan_name !== planName) changes.push(`plan ${before.plan_name} -> ${planName}`);
  if (before.modules.join() !== mods.join()) changes.push(`modules: ${mods.join(', ')}`);
  if (before.valid_until !== isoDate(until)) changes.push(`valid until ${isoDate(until)}`);
  if (before.is_trial !== trial) changes.push(trial ? 'marked as trial' : 'marked as paid');
  const summary = changes.length ? changes.join('; ') : 'Subscription saved';
  await platform(async (t) => {
    await t.query('update tuitionhub.institutions set plan_id=$1, plan_name=$2, modules=$3::text[], valid_until=$4, is_trial=$5, max_students=$6, max_staff=$7, sub_notes=$8, updated_at=now() where id=$9',
      [plan?.id ?? null, planName, textArray(mods), isoDate(until), trial, Number(b.maxStudents) > 0 ? Number(b.maxStudents) : null, Number(b.maxStaff) > 0 ? Number(b.maxStaff) : null, trim(b.notes, 500), id]);
    await inst.event(t, id, before.plan_name === planName ? 'MODULES_CHANGED' : 'PLAN_CHANGED', summary, me.name, null, null, until);
  });
  log.info(`OWNER: ${mask.id(me.userId)} changed subscription of ${mask.id(id)}: ${summary}`);
  await audit(id, me.userId, me.name, 'UPDATE', 'Subscription', id, summary, c.ip);
  return inst.subscriptionView(await one(id));
});

route('POST', '/platform/institutions/:id/free-period', async (c) => {
  const me = requirePerm(c, 'PLATFORM_SUPPORT'), id = c.params.id;
  const months = Number(c.body.months) || 0;
  if (months < 1 || months > 36) throw ApiError.bad('Months must be between 1 and 36');
  const i = await one(id);
  const until = isoDate(addMonths(new Date(i.valid_until + 'T00:00:00Z'), months));
  const note = trim(c.body.note, 200);
  await platform(async (t) => {
    await t.query('update tuitionhub.institutions set valid_until = $1, updated_at = now() where id = $2', [until, id]);
    await inst.event(t, id, 'FREE_PERIOD', `${months} month(s) free${note ? ': ' + note : ''}`, me.name, null, months, until);
  });
  log.info(`OWNER: ${mask.id(me.userId)} gave ${months} free month(s) to ${mask.id(id)}, valid until ${until}`);
  await audit(id, me.userId, me.name, 'UPDATE', 'Subscription', id, `${months} free month(s) given`, c.ip);
  return view(await one(id), true);
});

route('POST', '/platform/institutions/:id/extend-trial', async (c) => {
  const me = requirePerm(c, 'PLATFORM_SUPPORT'), id = c.params.id;
  const days = Number(c.body.days) || 0;
  if (days < 1 || days > 365) throw ApiError.bad('Days must be 1 - 365');
  const i = await one(id);
  const today = isoDate(todayIst());
  const from = i.valid_until > today ? new Date(i.valid_until + 'T00:00:00Z') : todayIst();
  const until = isoDate(addDays(from, days));
  const wasPaid = !i.is_trial && i.valid_until >= today;
  const note = trim(c.body.note, 200);
  await platform(async (t) => {
    await t.query("update tuitionhub.institutions set valid_until = $1, is_trial = $2, status = case when status = 'SUSPENDED' then 'ACTIVE' else status end, updated_at = now() where id = $3", [until, !wasPaid, id]);
    await inst.event(t, id, 'FREE_PERIOD', `${days} free day(s) added${note ? ': ' + note : ''}`, me.name, null, null, until);
  });
  log.info(`OWNER: ${mask.id(me.userId)} added ${days} free day(s) to institution ${mask.id(id)}, valid until ${until}`);
  await audit(id, me.userId, me.name, 'UPDATE', 'Subscription', id, `${days} free day(s) added`, c.ip);
  return view(await one(id), true);
});

route('POST', '/platform/institutions/:id/subscription-payment', async (c) => {
  const me = requirePerm(c, 'PLATFORM_BILLING'), id = c.params.id, b = c.body;
  const amount = Number(b.amount), months = Number(b.months);
  if (!(amount >= 0) || !Number.isInteger(months) || months < 1 || months > 60) throw ApiError.bad('Enter amount and months');
  const i = await one(id);
  const today = isoDate(todayIst());
  const start = i.is_trial || i.valid_until < today ? todayIst() : new Date(i.valid_until + 'T00:00:00Z');
  const until = isoDate(addMonths(start, months));
  const mode = String(b.mode ?? 'UPI').replace(/_/g, ' ').toLowerCase();
  const desc = `Payment received via ${mode}${blank(b.reference) ? '' : ` (ref ${trim(b.reference, 40)})`}${blank(b.note) ? '' : ': ' + trim(b.note, 200)}`;
  await platform(async (t) => {
    await t.query("update tuitionhub.institutions set valid_until = $1, is_trial = false, status = case when status = 'SUSPENDED' then 'ACTIVE' else status end, updated_at = now() where id = $2", [until, id]);
    await inst.event(t, id, 'PAYMENT_RECEIVED', desc, me.name, r2(amount), months, until);
  });
  log.info(`OWNER: ${mask.id(me.userId)} recorded subscription payment Rs ${r2(amount)} for ${months} month(s), institution ${mask.id(id)}, valid until ${until}`);
  await audit(id, me.userId, me.name, 'CREATE', 'SubscriptionPayment', id, `${desc}, Rs ${r2(amount)}`, c.ip);
  return view(await one(id), true);
});

async function history(id: string) {
  const rows = await platform((t) => t.q<{ id: string; at: Date; type: string; description: string; by_name: string; amount: string | null; months: number | null; valid_until: string | null }>(
    "select id, at, type, description, by_name, amount, months, to_char(valid_until, 'YYYY-MM-DD') as valid_until from tuitionhub.subscription_events where institution_id = $1 order by at desc", [id]));
  return rows.map((r) => ({ id: r.id, institutionId: id, at: r.at.toISOString(), type: r.type, description: r.description, by: r.by_name,
    ...(r.amount != null ? { amount: Number(r.amount) } : {}), ...(r.months != null ? { months: r.months } : {}), ...(r.valid_until ? { validUntil: r.valid_until } : {}) }));
}
route('GET', '/platform/institutions/:id/history', async (c) => { requirePerm(c, 'PLATFORM_VIEW'); return history(c.params.id); });

route('POST', '/platform/institutions/:id/reset-owner-password', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), id = c.params.id;
  await one(id);
  const o = await platform((t) => t.one<UserRow>("select * from tuitionhub.app_users where institution_id = $1 and 'INSTITUTION_ADMIN' = any(roles) order by created_at limit 1", [id]));
  if (!o) throw ApiError.notFound('Owner account');
  const link = await createLink(o.id, o.status === 'INVITED' ? 'INVITE' : 'RESET', me.userId);
  await platform((t) => inst.event(t, id, 'NOTE', `Password link created for ${o.email} by ${me.name}`, me.name));
  await audit(id, me.userId, me.name, 'UPDATE', 'User', o.id, 'Owner password link created', c.ip);
  return { link, message: `Link created for ${o.email}. It works for 24 hours and needs the SMS code sent to ${mask.phone(o.phone)}.` };
});

/** Account data only - never the institution's students, staff or payments. */
route('GET', '/platform/institutions/:id/export', async (c) => {
  requirePerm(c, 'PLATFORM_ADMIN');
  const i = await one(c.params.id);
  return { exportedAt: new Date().toISOString(), note: 'Account data only. Client data (students, staff, payments) is encrypted and is not visible to SR Software Technologies.',
    institution: await view(i, true), subscriptionHistory: await history(i.id) };
});

// ---------------------------------------------------------------- plans
const planView = (p: inst.Plan, counts?: Map<string, number>) => ({
  id: p.id, name: p.name, description: p.description, modules: p.modules, monthlyPrice: Number(p.monthly_price), yearlyPrice: Number(p.yearly_price),
  maxStudents: p.max_students, maxStaff: p.max_staff, trialDays: p.trial_days, isActive: p.is_active, isDefault: p.is_default,
  ...(counts ? { institutionCount: counts.get(p.id) ?? 0 } : {}),
});
route('GET', '/platform/plans', async (c) => {
  requirePerm(c, 'PLATFORM_VIEW');
  const rows = await platform((t) => t.q<{ plan_id: string; c: string }>('select plan_id, count(*) c from tuitionhub.institutions where plan_id is not null group by plan_id'));
  const counts = new Map(rows.map((r) => [r.plan_id, Number(r.c)]));
  return (await inst.plans()).map((p) => planView(p, counts));
});
function planParams(b: Record<string, unknown>) {
  const name = trim(b.name, 80);
  if (!name || name.length < 2) throw ApiError.bad('Plan name is required', 'name', 'Required');
  const mp = Number(b.monthlyPrice ?? 0), yp = Number(b.yearlyPrice ?? 0);
  if (!(mp >= 0 && yp >= 0 && mp <= 10_000_000 && yp <= 100_000_000)) throw ApiError.bad('Prices must be 0 or more');
  const trial = b.trialDays == null ? 30 : Number(b.trialDays);
  if (!(trial >= 0 && trial <= 365)) throw ApiError.bad('Trial days must be 0 - 365');
  return [name, trim(b.description, 300), textArray(withDependencies(b.modules)), mp, yp, Number(b.maxStudents) > 0 ? Number(b.maxStudents) : null,
    Number(b.maxStaff) > 0 ? Number(b.maxStaff) : null, trial, b.isActive !== false, b.isDefault === true] as const;
}
route('POST', '/platform/plans', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN');
  const p = planParams(c.body), id = uuid();
  await platform(async (t) => {
    if (p[9]) await t.query('update tuitionhub.plans set is_default = false where is_default');
    await t.query('insert into tuitionhub.plans (id, name, description, modules, monthly_price, yearly_price, max_students, max_staff, trial_days, is_active, is_default) values ($1,$2,$3,$4::text[],$5,$6,$7,$8,$9,$10,$11)', [id, ...p]);
  });
  await audit(null, me.userId, me.name, 'CREATE', 'Plan', id, `Plan created: ${p[0]}`, c.ip);
  return planView((await inst.plan(id))!);
});
route('PUT', '/platform/plans/:id', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), id = c.params.id;
  if (!(await inst.plan(id))) throw ApiError.notFound('Plan');
  const p = planParams(c.body);
  await platform(async (t) => {
    if (p[9]) await t.query('update tuitionhub.plans set is_default = false where is_default and id <> $1', [id]);
    await t.query('update tuitionhub.plans set name=$2, description=$3, modules=$4::text[], monthly_price=$5, yearly_price=$6, max_students=$7, max_staff=$8, trial_days=$9, is_active=$10, is_default=$11 where id=$1', [id, ...p]);
  });
  await audit(null, me.userId, me.name, 'UPDATE', 'Plan', id, `Plan updated: ${p[0]}`, c.ip);
  return planView((await inst.plan(id))!);
});
route('DELETE', '/platform/plans/:id', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), id = c.params.id;
  const used = await platform((t) => t.one('select 1 where exists(select 1 from tuitionhub.institutions where plan_id = $1) or exists(select 1 from tuitionhub.billing_requests where plan_id = $1)', [id]));
  if (used) throw ApiError.conflict('Institutions are using this plan. Deactivate it instead.');
  await platform((t) => t.query('delete from tuitionhub.plans where id = $1', [id]));
  await audit(null, me.userId, me.name, 'DELETE', 'Plan', id, 'Plan deleted', c.ip);
  return {};
});

// ---------------------------------------------------------------- company settings & website
route('GET', '/platform/settings', async (c) => { requirePerm(c, 'PLATFORM_VIEW'); return pc.settings(); });
route('PUT', '/platform/settings', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN'), b = c.body;
  const s = await pc.settings();
  const company = String(b.companyName ?? '').trim();
  if (!company || company.length > 120) throw ApiError.bad('Company name is required', 'companyName', 'Required');
  const trial = Number(b.defaultTrialDays);
  if (!(Number.isInteger(trial) && trial >= 0 && trial <= 365)) throw ApiError.bad('Trial days must be 0-365', 'defaultTrialDays', '0 - 365');
  const gst = Number(b.gstPercent ?? 0);
  if (!(gst >= 0 && gst <= 28)) throw ApiError.bad('GST must be 0 - 28%', 'gstPercent', '0 - 28');
  const email = String(b.supportEmail ?? '').trim();
  if (email && !EMAIL_RE.test(email)) throw ApiError.bad('Support email looks wrong', 'supportEmail', 'Invalid');
  const def = b.defaultPlanId ? String(b.defaultPlanId) : null;
  if (def && !(await inst.plan(def))) throw ApiError.bad('Default plan not found', 'defaultPlanId', 'Invalid');
  const logo = typeof b.logoUrl === 'string' && b.logoUrl ? b.logoUrl : null;
  if (logo && !(logo.startsWith('https://') || logo.startsWith('data:image/'))) throw ApiError.bad('Logo must be an https:// link or an uploaded image', 'logoUrl', 'Invalid');
  if (logo && logo.length > 400_000) throw ApiError.bad('Logo image is too large (max 300 KB)', 'logoUrl', 'Too large');
  const a = b.announcement ?? {};
  Object.assign(s, { companyName: company, address: trim(b.address, 300) ?? '', supportEmail: email, supportPhone: trim(b.supportPhone, 20) ?? '', website: trim(b.website, 120) ?? '',
    logoUrl: logo, defaultPlanId: def, defaultTrialDays: trial, expiryGraceDays: Math.max(0, Math.min(60, Number(b.expiryGraceDays) || 0)), gstPercent: gst,
    announcement: { active: a.active === true, text: trim(a.text, 300) ?? '', level: a.level === 'warning' ? 'warning' : 'info' } });
  await pc.save('settings', s, me.name);
  await audit(null, me.userId, me.name, 'UPDATE', 'PlatformSettings', 'settings', 'Company settings updated', c.ip);
  return pc.settings();
});
route('GET', '/platform/site', async (c) => { requirePerm(c, 'PLATFORM_ADMIN'); return pc.site(); });
route('PUT', '/platform/site', async (c) => {
  const me = requirePerm(c, 'PLATFORM_ADMIN');
  const ids = new Set((await inst.plans()).map((p) => p.id));
  const clean = { ...pc.cleanSite(c.body, await pc.site(), ids), updatedAt: new Date().toISOString(), updatedBy: me.name };
  await pc.save('site', clean, me.name);
  await audit(null, me.userId, me.name, 'UPDATE', 'Website', 'site', 'Company website updated', c.ip);
  return clean;
});

