import { audit } from '@/lib/audit';
import { platform, tenant } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import * as inst from '@/lib/institutions';
import { log, mask } from '@/lib/log';
import * as pc from '@/lib/platformConfig';
import { requireInstitution, requirePerm, route, type Ctx } from '@/lib/router';
import { addDays, addMonths, isoDate, parseDate, r2, todayIst, trim, uuid } from '@/lib/util';

/** Subscription payments: institution pays by UPI / bank and submits the reference; the company verifies it. */
type Q = { planId: string; planName: string; cycle: string; periods: number; months: number; baseAmount: number; discountPercent: number; discount: number; gst: number; total: number; offerCode?: string; offerTitle?: string };
async function quote(b: Record<string, unknown>): Promise<Q> {
  const plan = (await inst.plans()).find((p) => p.is_active && p.id === b.planId);
  if (!plan) throw ApiError.bad('Choose a plan', 'planId', 'Required');
  const cycle = b.cycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const periods = b.periods == null ? 1 : Number(b.periods);
  if (!(Number.isInteger(periods) && periods >= 1 && periods <= (cycle === 'YEARLY' ? 3 : 12))) throw ApiError.bad(cycle === 'YEARLY' ? 'Choose 1 - 3 years' : 'Choose 1 - 12 months');
  let offer = null;
  if (b.offerCode) { offer = await pc.findOffer(b.offerCode, plan.id); if (!offer) throw ApiError.bad('This offer code is not valid for this plan or has expired', 'offerCode', 'Invalid code'); }
  const base = r2((cycle === 'YEARLY' ? Number(plan.yearly_price) : Number(plan.monthly_price)) * periods);
  const pct = Number(offer?.discountPercent ?? 0), discount = r2((base * pct) / 100), gst = r2(((base - discount) * (await pc.gstPercent())) / 100);
  return { planId: plan.id, planName: plan.name, cycle, periods, months: cycle === 'YEARLY' ? periods * 12 : periods, baseAmount: base, discountPercent: pct, discount, gst,
    total: Math.round(base - discount + gst), ...(offer ? { offerCode: offer.code, offerTitle: offer.title } : {}) };
}

type BR = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const SEL = `select b.*, to_char(b.paid_on, 'YYYY-MM-DD') as paid_on, i.name as inst_name, i.slug as inst_slug from tuitionhub.billing_requests b join tuitionhub.institutions i on i.id = b.institution_id`;
const view = (r: BR) => ({
  id: r.id, institutionId: r.institution_id, status: r.status, planId: r.plan_id, planName: r.plan_name, cycle: r.cycle, periods: r.periods, months: r.months,
  baseAmount: Number(r.base_amount), discountPercent: Number(r.discount_percent), discount: Number(r.discount), gst: Number(r.gst), total: Number(r.total),
  offerCode: r.offer_code, offerTitle: r.offer_title, mode: r.mode, reference: r.reference, paidOn: r.paid_on, payerName: r.payer_name, note: r.note,
  submittedBy: r.submitted_by, submittedAt: r.submitted_at?.toISOString(), decidedBy: r.decided_by, decidedAt: r.decided_at?.toISOString() ?? null, decisionNote: r.decision_note,
  ...(r.inst_name ? { institutionName: r.inst_name, institutionSlug: r.inst_slug } : {}),
});
async function one(id: string) {
  const r = await platform((t) => t.one<BR>(`${SEL} where b.id = $1`, [id]));
  if (!r) throw ApiError.notFound('Payment');
  return r;
}
function owner(c: Ctx) {
  const u = requireInstitution(c);
  if (!u.permissions.includes('INSTITUTION_MANAGE')) throw ApiError.forbidden('Only the institution admin can manage the subscription');
  return u;
}

route('GET', '/billing', async (c) => {
  const u = owner(c);
  const site = await pc.site(), s = await pc.settings();
  return {
    payment: site.payment ?? {}, plans: await inst.publicPlans(await pc.defaultTrialDays()),
    offers: (site.offers ?? []).filter((o: BR) => pc.offerLive(o) && Number(o.discountPercent) > 0),
    requests: (await tenant(u.institutionId, (t) => t.q<BR>("select *, to_char(paid_on, 'YYYY-MM-DD') as paid_on from tuitionhub.billing_requests where institution_id = $1 order by submitted_at desc", [u.institutionId]))).map(view),
    gstPercent: await pc.gstPercent(), companyName: s.companyName ?? '', supportPhone: s.supportPhone ?? '', supportEmail: s.supportEmail ?? '',
  };
});
route('POST', '/billing/quote', async (c) => { owner(c); return quote(c.body); });

route('POST', '/billing/requests', async (c) => {
  const u = owner(c), b = c.body;
  const q = await quote(b);
  const mode = ['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE'].includes(b.mode) ? b.mode : 'UPI';
  const ref = String(b.reference ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,30}$/.test(ref)) throw ApiError.bad('Enter the UTR / transaction ID (6 - 30 letters or digits)', 'reference', 'Required');
  const paidOn = parseDate(b.paidOn), today = isoDate(todayIst());
  if (!paidOn || isoDate(paidOn) > today || isoDate(paidOn) < isoDate(addDays(todayIst(), -90))) throw ApiError.bad('Enter the payment date (within the last 90 days, not in the future)', 'paidOn', 'Invalid');
  const payer = trim(b.payerName, 80);
  if (!payer || payer.length < 2) throw ApiError.bad('Enter the name of the person who paid', 'payerName', 'Required');
  const id = uuid();
  await platform(async (t) => {
    if (await t.one("select 1 from tuitionhub.billing_requests where institution_id = $1 and status = 'PENDING'", [u.institutionId])) throw ApiError.bad('You already have a payment waiting for verification. Please wait or cancel it first.');
    if (await t.one("select 1 from tuitionhub.billing_requests where reference = $1 and status <> 'REJECTED'", [ref])) throw ApiError.bad('This transaction ID was already submitted', 'reference', 'Already used');
    await t.query(`insert into tuitionhub.billing_requests (id, institution_id, plan_id, plan_name, cycle, periods, months, base_amount, discount_percent, discount, gst, total, offer_code, offer_title, mode, reference, paid_on, payer_name, note, submitted_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
      [id, u.institutionId, q.planId, q.planName, q.cycle, q.periods, q.months, q.baseAmount, q.discountPercent, q.discount, q.gst, q.total, q.offerCode ?? null, q.offerTitle ?? null, mode, ref, isoDate(paidOn), payer, trim(b.note, 300), u.name]);
    await inst.event(t, u.institutionId, 'NOTE', `Payment of Rs ${q.total} submitted for verification (${mode}, ref ${ref}) for ${q.planName}, ${q.months} month(s)`, u.name);
  });
  log.info(`BILLING: institution ${mask.id(u.institutionId)} submitted payment ${mask.id(id)} of Rs ${q.total} via ${mode} for ${q.planName}`);
  await audit(u.institutionId, u.userId, u.name, 'CREATE', 'BillingRequest', id, `Subscription payment submitted, ref ${ref}`, c.ip);
  return view(await one(id));
});

route('POST', '/billing/requests/:id/cancel', async (c) => {
  const u = owner(c);
  const n = await tenant(u.institutionId, async (t) => (await t.query("delete from tuitionhub.billing_requests where id = $1 and institution_id = $2 and status = 'PENDING'", [c.params.id, u.institutionId])).rowCount);
  if (!n) throw ApiError.bad('Only a pending payment can be cancelled');
  await audit(u.institutionId, u.userId, u.name, 'DELETE', 'BillingRequest', c.params.id, 'Pending payment cancelled', c.ip);
  return {};
});

route('GET', '/platform/billing', async (c) => {
  requirePerm(c, 'PLATFORM_BILLING');
  const s = c.query.get('status') || null;
  return (await platform((t) => t.q<BR>(`${SEL} where ($1::text is null or b.status = $1) order by case when b.status = 'PENDING' then 0 else 1 end, b.submitted_at desc limit 500`, [s]))).map(view);
});

route('POST', '/platform/billing/:id/approve', async (c) => {
  const me = requirePerm(c, 'PLATFORM_BILLING'), id = c.params.id;
  const r = await one(id);
  if (r.status !== 'PENDING') throw ApiError.bad('Already decided');
  await platform(async (t) => {
    const n = (await t.query("update tuitionhub.billing_requests set status = 'APPROVED', decided_by = $1, decided_at = now(), decision_note = $2 where id = $3 and status = 'PENDING'", [me.name, trim(c.body?.note, 300), id])).rowCount;
    if (!n) throw ApiError.bad('Already decided');
    const i = await inst.find(t, r.institution_id);
    const plan = await inst.plan(r.plan_id);
    const today = isoDate(todayIst());
    const start = i.is_trial || i.valid_until < today ? todayIst() : new Date(i.valid_until + 'T00:00:00Z');
    const until = isoDate(addMonths(start, r.months));
    if (plan) await t.query(`update tuitionhub.institutions set plan_id=$1, plan_name=$2, modules=$3, max_students=$4, max_staff=$5, valid_until=$6, is_trial=false,
      status = case when status = 'SUSPENDED' then 'ACTIVE' else status end, updated_at=now() where id=$7`, [plan.id, plan.name, plan.modules, plan.max_students, plan.max_staff, until, i.id]);
    else await t.query("update tuitionhub.institutions set valid_until=$1, is_trial=false, status = case when status = 'SUSPENDED' then 'ACTIVE' else status end, updated_at=now() where id=$2", [until, i.id]);
    await inst.event(t, i.id, 'PAYMENT_RECEIVED', `Payment verified: ${String(r.mode).replace(/_/g, ' ').toLowerCase()} ref ${r.reference}, ${r.plan_name} for ${r.months} month(s)${r.offer_code ? ', offer ' + r.offer_code : ''}`, me.name, Number(r.total), r.months, until);
  });
  log.info(`BILLING: ${mask.id(me.userId)} APPROVED payment ${mask.id(id)} of institution ${mask.id(r.institution_id)} (${r.months} months)`);
  await audit(r.institution_id, me.userId, me.name, 'UPDATE', 'BillingRequest', id, `Payment approved, ref ${r.reference}`, c.ip);
  return view(await one(id));
});

route('POST', '/platform/billing/:id/reject', async (c) => {
  const me = requirePerm(c, 'PLATFORM_BILLING'), id = c.params.id;
  const note = trim(c.body?.note, 300);
  if (!note || note.length < 3) throw ApiError.bad('Give a reason so the institution knows what to fix', 'note', 'Required');
  const r = await one(id);
  if (r.status !== 'PENDING') throw ApiError.bad('Already decided');
  await platform(async (t) => {
    const n = (await t.query("update tuitionhub.billing_requests set status = 'REJECTED', decided_by = $1, decided_at = now(), decision_note = $2 where id = $3 and status = 'PENDING'", [me.name, note, id])).rowCount;
    if (!n) throw ApiError.bad('Already decided');
    await inst.event(t, r.institution_id, 'NOTE', `Payment ref ${r.reference} rejected: ${note}`, me.name);
  });
  log.info(`BILLING: ${mask.id(me.userId)} REJECTED payment ${mask.id(id)} of institution ${mask.id(r.institution_id)}`);
  await audit(r.institution_id, me.userId, me.name, 'UPDATE', 'BillingRequest', id, `Payment rejected: ${note}`, c.ip);
  return view(await one(id));
});
