import { audit } from '@/lib/audit';
import { ensureKey } from '@/lib/crypto';
import { platform, textArray } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import * as inst from '@/lib/institutions';
import { log, mask } from '@/lib/log';
import { normalize, verifyOtp } from '@/lib/otp';
import * as pc from '@/lib/platformConfig';
import * as rl from '@/lib/ratelimit';
import { route } from '@/lib/router';
import { startSession } from '@/lib/session';
import { getUser } from '@/lib/users';
import { addDays, checkPassword, EMAIL_RE, isoDate, lower, todayIst, trim, uuid } from '@/lib/util';
import { hashPassword } from './auth';

/** No sign-in needed: company website, plans, offers, institution branding, sign-up. */
route('GET', '/public/site', async () => {
  const site = structuredClone(await pc.site());
  delete site.payment;
  site.services = (site.services ?? []).filter((x: { active?: boolean }) => x.active !== false);
  site.features = (site.features ?? []).filter((x: { active?: boolean }) => x.active !== false);
  site.offers = (site.offers ?? []).filter(pc.offerLive);
  const s = await pc.settings();
  return {
    site, company: { name: s.companyName ?? '', address: s.address ?? '', email: s.supportEmail ?? '', phone: s.supportPhone ?? '', logoUrl: typeof s.logoUrl === 'string' ? s.logoUrl : null },
    plans: await inst.publicPlans(await pc.defaultTrialDays()), trialDays: await pc.defaultTrialDays(),
  };
}, true);

route('GET', '/public/offers/:code', async (c) => {
  await rl.take(`offer:${c.ip}`, 30, 600, 'Too many tries. Please wait a few minutes.');
  const o = await pc.findOffer(c.params.code, c.query.get('planId'));
  if (!o) throw ApiError.bad('This offer code is not valid or has expired');
  return { code: o.code, title: o.title, discountPercent: Number(o.discountPercent ?? 0), extraFreeDays: Number(o.extraFreeDays ?? 0), validUntil: o.validUntil ?? null };
}, true);

route('GET', '/public/institutions/slug-available', async (c) => {
  await rl.take(`slug:${c.ip}`, 60, 600, 'Too many checks. Please wait a few minutes.');
  const s = lower(c.query.get('slug'));
  return { available: s !== 'platform' && !(await platform((t) => inst.findBySlug(t, s))) };
}, true);

route('GET', '/public/institutions/:slug/branding', async (c) => {
  if (c.params.slug === 'platform') {
    const s = await pc.settings();
    return { slug: 'platform', name: await pc.companyName(), branding: { primaryColor: '#0F172A', secondaryColor: '#2563EB', tagline: 'App owner console', logoUrl: typeof s.logoUrl === 'string' ? s.logoUrl : null } };
  }
  const i = await platform((t) => inst.findBySlug(t, c.params.slug));
  if (!i || i.status === 'SUSPENDED') throw ApiError.notFound('Institution');
  return { slug: i.slug, name: i.name, branding: i.branding };
}, true);

// ---------------------------------------------------------------- self sign-up (details + SMS code)
const TYPES = ['TUITION', 'COACHING', 'SCHOOL', 'COLLEGE'];
route('POST', '/public/institutions/register', async (c) => {
  const b = c.body;
  log.info(`SIGNUP step 2: registration form received type=${b.type} email=${mask.email(b.email)}`);
  const e = ApiError.bad('Please fix the highlighted fields');
  const name = trim(b.institutionName, 120), owner = trim(b.ownerName, 80), email = lower(b.email), city = trim(b.city, 80);
  if (!name || name.length < 2) e.field('institutionName', 'Required');
  if (!owner || owner.length < 2) e.field('ownerName', 'Required');
  if (!EMAIL_RE.test(email) || email.length > 120) e.field('email', 'Valid email required');
  if (!TYPES.includes(b.type)) e.field('type', 'Choose a type');
  if (b.acceptTerms !== true) e.field('acceptTerms', 'You must accept the terms');
  if (Object.keys(e.errors).length) throw e;
  checkPassword(b.password, 'password');
  const phone = normalize(b.phone);
  await rl.check(`register:ip:${c.ip}`, 5, 86400, 'Too many sign-ups from this network today. Please contact support.');
  if (await platform((t) => t.one('select 1 from tuitionhub.app_users where institution_id is not null and lower(email) = $1', [email])))
    throw ApiError.bad('This email is already registered. Please sign in instead.', 'email', 'Already registered');

  const active = (await inst.plans()).filter((p) => p.is_active);
  if (!active.length) throw ApiError.conflict('No plans are available. Please contact support.');
  const defId = (await pc.settings()).defaultPlanId;
  const plan = active.find((p) => p.id === b.planId) ?? active.find((p) => p.id === defId) ?? active.find((p) => p.is_default) ?? active[0];
  let offer = null;
  if (b.offerCode) { offer = await pc.findOffer(b.offerCode, plan.id); if (!offer) throw pc.invalidOffer(); }
  const base = (await pc.defaultTrialDays()) > 0 ? await pc.defaultTrialDays() : plan.trial_days;
  const trialDays = base + Number(offer?.extraFreeDays ?? 0);
  const validUntil = isoDate(addDays(todayIst(), trialDays));
  log.info(`SIGNUP step 3: details valid, plan=${plan.name} trial ${trialDays} days${offer ? ' (offer ' + offer.code + ')' : ''}`);

  const v = await verifyOtp(b.otpToken, b.otpCode, 'REGISTER');
  if (v.phone !== phone) throw ApiError.bad('The code was sent to a different number. Please verify this number.', 'phone', 'Not verified');
  await rl.hit(`register:ip:${c.ip}`);
  log.info(`SIGNUP step 4: mobile ${mask.phone(phone)} verified by SMS code`);

  const iid = uuid(), uid = uuid(), pw = await hashPassword(b.password);
  const slug = await platform(async (t) => {
    const slug = await inst.uniqueSlug(t, name!);
    await t.query(`insert into tuitionhub.institutions (id, slug, name, type, email, phone, city, status, branding, settings, plan_id, plan_name, modules, is_trial, valid_until, max_students, max_staff)
      values ($1,$2,$3,$4,$5,$6,$7,'ACTIVE',$8::jsonb,$9::jsonb,$10,$11,$12::text[],true,$13,$14,$15)`,
      [iid, slug, name, b.type, email, phone, city, JSON.stringify(inst.defaultBranding()), JSON.stringify(inst.defaultSettings(slug, plan.modules.includes('HOSTEL'))),
        plan.id, plan.name, textArray(plan.modules), validUntil, plan.max_students, plan.max_staff]);
    await inst.event(t, iid, 'CREATED', `Registered on ${plan.name} with ${trialDays} days free`, 'System', null, null, validUntil);
    if (offer) await inst.event(t, iid, 'FREE_PERIOD', `Offer ${offer.code} applied at signup: ${offer.extraFreeDays ?? 0} extra free days`, 'System');
    await t.query(`insert into tuitionhub.app_users (id, institution_id, name, email, phone, phone_verified, roles, status, password_hash)
      values ($1,$2,$3,$4,$5,true,'{INSTITUTION_ADMIN,TEACHER}','ACTIVE',$6)`, [uid, iid, owner, email, phone, pw]);
    return slug;
  });
  log.info(`SIGNUP step 5: institution ${mask.id(iid)} (${slug}) and owner ${mask.id(uid)} created`);
  await ensureKey(iid);
  log.info(`SIGNUP step 6: encryption key created for institution ${mask.id(iid)}`);
  await audit(iid, uid, owner, 'REGISTER', 'Institution', iid, `Institution registered: ${name}`, c.ip);
  const session = await startSession(await getUser(uid), c);
  log.info(`SIGNUP done: ${slug} signed in, trial until ${validUntil}`);
  return { ...session, slug, trialDays, validUntil, message: `Welcome! Your ${trialDays}-day free trial has started.` };
}, true);
