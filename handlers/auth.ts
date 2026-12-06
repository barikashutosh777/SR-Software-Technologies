import bcrypt from 'bcryptjs';
import { audit } from '@/lib/audit';
import { createCaptcha, verifyCaptcha } from '@/lib/captcha';
import { config } from '@/lib/config';
import { platform, textArray } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import * as inst from '@/lib/institutions';
import { log, mask } from '@/lib/log';
import { normalize, otpRequired, resendOtp, sendOtp, verifyOtp } from '@/lib/otp';
import { companyName } from '@/lib/platformConfig';
import * as rl from '@/lib/ratelimit';
import { needsLoginOtp } from '@/lib/roles';
import { route, user, type Ctx } from '@/lib/router';
import { checkCanUse, logout, refresh, revokeAll, revokeOthers, startSession } from '@/lib/session';
import { getUser, locked, userView, type UserRow } from '@/lib/users';
import { checkPassword, EMAIL_RE, lower, randomToken, sha256 } from '@/lib/util';

const FAIL_WINDOW = 900;
const hash = (p: string) => bcrypt.hash(p, config().security.bcryptCost);
let dummy: string | null = null;
const dummyHash = async () => (dummy ??= await bcrypt.hash('timing-equaliser-' + randomToken(8), config().security.bcryptCost));

// ================================================================== captcha
route('GET', '/auth/captcha', (c) => createCaptcha(c.ip), true);

// ================================================================== login
async function usersByEmail(email: string, slug: string, activeOnly = false): Promise<UserRow[]> {
  const st = activeOnly ? " and u.status = 'ACTIVE'" : '';
  return platform((t) => {
    if (slug === 'platform') return t.q<UserRow>(`select u.* from tuitionhub.app_users u where u.institution_id is null and lower(u.email) = $1${st}`, [email]);
    if (slug) return t.q<UserRow>(`select u.* from tuitionhub.app_users u join tuitionhub.institutions i on i.id = u.institution_id where i.slug = $1 and lower(u.email) = $2${st}`, [slug, email]);
    return t.q<UserRow>(`select u.* from tuitionhub.app_users u where lower(u.email) = $1${st}`, [email]);
  });
}

route('POST', '/auth/login', async (c) => {
  const b = c.body, email = lower(b.email), sec = config().security;
  if (!email || !b.password) throw ApiError.bad('Enter your email and password');
  const slug = lower(b.institutionSlug);
  log.info(`LOGIN step 1: sign-in attempt email=${mask.email(email)} institution=${slug || '(any)'}`);
  await rl.take(`login:ip:${c.ip}`, 40, FAIL_WINDOW, 'Too many sign-in attempts. Please wait 15 minutes.');
  const needCaptcha = (await rl.count(`loginfail:e:${email}`, FAIL_WINDOW)) >= sec.loginCaptchaAfter || (await rl.count(`loginfail:ip:${c.ip}`, FAIL_WINDOW)) >= sec.loginCaptchaAfter * 3;
  if (needCaptcha) { log.info('LOGIN step 1a: captcha required after earlier wrong passwords'); await verifyCaptcha(b.captchaId, b.captchaCode); log.info('LOGIN step 1a: captcha OK'); }

  const candidates = await usersByEmail(email, slug);
  const matched: UserRow[] = [];
  for (const u of candidates) if (u.password_hash && (await bcrypt.compare(String(b.password), u.password_hash))) matched.push(u);
  if (!candidates.length) await bcrypt.compare(String(b.password), await dummyHash()); // same time for unknown emails

  if (!matched.length) {
    await rl.hit(`loginfail:e:${email}`, `loginfail:ip:${c.ip}`);
    if (candidates.length === 1) {
      const u = candidates[0];
      if (u.failed_logins + 1 >= Math.max(3, sec.maxFailedLogins)) {
        log.warn(`LOGIN: account ${mask.id(u.id)} locked for ${sec.lockMinutes} min after ${sec.maxFailedLogins} wrong passwords`);
        await platform((t) => t.query("update tuitionhub.app_users set failed_logins = 0, locked_until = now() + make_interval(mins => $2) where id = $1", [u.id, sec.lockMinutes]));
      } else await platform((t) => t.query('update tuitionhub.app_users set failed_logins = failed_logins + 1 where id = $1', [u.id]));
    }
    const fails = await rl.count(`loginfail:e:${email}`, FAIL_WINDOW);
    log.warn(`LOGIN step 2: wrong email or password for ${mask.email(email)} (accounts found: ${candidates.length}, failures in 15 min: ${fails})`);
    const e = ApiError.unauthorized('Invalid email or password');
    if (fails >= sec.loginCaptchaAfter) e.with('captchaRequired', true);
    throw e;
  }
  if (matched.length > 1) {
    const choices = [];
    for (const u of matched) {
      if (!u.institution_id) choices.push({ slug: 'platform', name: await companyName() });
      else { const i = await platform((t) => inst.find(t, u.institution_id!)); choices.push({ slug: i.slug, name: i.name }); }
    }
    log.info(`LOGIN step 2: email ${mask.email(email)} matches ${matched.length} institutions, asking the user to choose`);
    throw new ApiError(409, 'This email is used in more than one institution. Choose one.').with('code', 'CHOOSE_INSTITUTION').with('institutions', choices);
  }
  const u = matched[0];
  log.info(`LOGIN step 2: password OK user=${mask.id(u.id)} roles=[${u.roles.join(',')}] institution=${mask.id(u.institution_id)}`);
  if (locked(u)) { log.warn(`LOGIN blocked: account ${mask.id(u.id)} is locked`); throw ApiError.tooMany('Account temporarily locked after repeated failed attempts. Try again later or reset your password.'); }
  if (u.status === 'INVITED') throw ApiError.forbidden('Please activate your account using the invitation link first.');
  await checkCanUse(u);
  await rl.reset(`loginfail:e:${email}`);
  if (needsLoginOtp(u.roles)) {
    const sent = await sendOtp('LOGIN', u.phone, u.id, u.institution_id, c.ip);
    log.info(`LOGIN step 3: SMS code sent to ${mask.phone(u.phone)} (challenge ${mask.id(sent.otpToken)}), waiting for /auth/login/verify`);
    return otpRequired(sent);
  }
  log.info(`LOGIN done: user=${mask.id(u.id)} signed in without SMS code (role does not need it)`);
  await audit(u.institution_id, u.id, u.name, 'LOGIN', 'User', u.id, 'Signed in', c.ip);
  return startSession(u, c);
}, true);

route('POST', '/auth/login/verify', async (c) => {
  log.info(`LOGIN step 4: checking SMS code for challenge ${mask.id(c.body.otpToken)}`);
  await rl.take(`otpverify:ip:${c.ip}`, 30, FAIL_WINDOW, 'Too many attempts. Please wait 15 minutes.');
  const v = await verifyOtp(c.body.otpToken, c.body.otpCode, 'LOGIN');
  const u = await getUser(v.userId!);
  if (u.phone !== v.phone) throw ApiError.bad('Your mobile number changed. Please sign in again.');
  if (locked(u)) throw ApiError.tooMany('Account temporarily locked. Try again later.');
  await checkCanUse(u);
  await platform((t) => t.query('update tuitionhub.app_users set phone_verified = true where id = $1 and not phone_verified', [u.id]));
  log.info(`LOGIN done: user=${mask.id(u.id)} signed in with password + SMS code`);
  await audit(u.institution_id, u.id, u.name, 'LOGIN', 'User', u.id, 'Signed in with SMS code', c.ip);
  return startSession(u, c);
}, true);

route('POST', '/auth/refresh', (c) => refresh(c), true);
route('POST', '/auth/logout', async (c) => { await logout(c); return {}; }, true);
route('GET', '/auth/me', async (c) => { const u = await getUser(user(c).userId); await checkCanUse(u); return userView(u); });

route('POST', '/auth/change-password', async (c) => {
  const id = user(c).userId;
  await rl.take(`chpw:${id}`, 10, FAIL_WINDOW, 'Too many attempts. Please wait 15 minutes.');
  const u = await getUser(id);
  if (!c.body.currentPassword || !u.password_hash || !(await bcrypt.compare(String(c.body.currentPassword), u.password_hash)))
    throw ApiError.bad('Current password is incorrect', 'currentPassword', 'Current password is incorrect');
  checkPassword(c.body.newPassword, 'newPassword');
  if (c.body.newPassword === c.body.currentPassword) throw ApiError.bad('New password must be different', 'newPassword', 'Same as current');
  await platform(async (t) => t.query('update tuitionhub.app_users set password_hash = $1, updated_at = now() where id = $2', [await hash(c.body.newPassword), id]));
  await revokeOthers(id, c);
  log.info(`PASSWORD changed by user ${mask.id(id)}; other devices signed out`);
  await audit(u.institution_id, u.id, u.name, 'PASSWORD_CHANGE', 'User', u.id, 'Password changed', c.ip);
  return { message: 'Password changed. Other devices have been signed out.' };
});

// ================================================================== sign-up code
route('POST', '/auth/otp/send', async (c) => {
  if (c.body.purpose !== 'REGISTER') throw ApiError.bad('This code type cannot be requested here');
  const phone = normalize(c.body.phone);
  log.info(`SIGNUP step 1: SMS code requested for ${mask.phone(phone)}`);
  await verifyCaptcha(c.body.captchaId, c.body.captchaCode);
  log.info('SIGNUP step 1: captcha OK, sending SMS code');
  return sendOtp('REGISTER', phone, null, null, c.ip);
}, true);
route('POST', '/auth/otp/resend', (c) => resendOtp(c.body.otpToken, c.ip), true);

// ================================================================== forgot / reset password
const GENERIC_RESET = 'If an account exists for this email, we have sent a 6-digit code to its registered mobile number.';
route('POST', '/auth/forgot-password', async (c) => {
  const email = lower(c.body.email);
  if (!EMAIL_RE.test(email)) throw ApiError.bad('Enter a valid email', 'email', 'Invalid email');
  log.info(`RESET step 1: forgot password for ${mask.email(email)}`);
  await verifyCaptcha(c.body.captchaId, c.body.captchaCode);
  const slug = lower(c.body.institutionSlug);
  const found = await usersByEmail(email, slug, true);
  const o = config().otp;
  if (!found.length) {
    log.info(`RESET step 1: no active account for ${mask.email(email)} - answering the same way, no SMS sent`);
    return { message: GENERIC_RESET, otpToken: crypto.randomUUID(), resendAfter: o.resendAfterSec, expiresIn: o.ttlSec };
  }
  const target = found.reduce((a, b) => ((b.last_login_at?.getTime() ?? 0) > (a.last_login_at?.getTime() ?? 0) ? b : a));
  const sent = await sendOtp('RESET_PASSWORD', target.phone, target.id, target.institution_id, c.ip, { email, slug });
  log.info(`RESET step 2: SMS code sent to ${mask.phone(target.phone)} for user ${mask.id(target.id)}`);
  return { message: GENERIC_RESET, otpToken: sent.otpToken, resendAfter: sent.resendAfter, expiresIn: sent.expiresIn };
}, true);

route('POST', '/auth/reset-password', async (c) => {
  checkPassword(c.body.password, 'password');
  await rl.take(`otpverify:ip:${c.ip}`, 30, FAIL_WINDOW, 'Too many attempts. Please wait 15 minutes.');
  const v = await verifyOtp(c.body.otpToken, c.body.otpCode, 'RESET_PASSWORD');
  const email = String(v.context.email ?? ''), slug = String(v.context.slug ?? '');
  const targets = (await usersByEmail(email, slug, true)).filter((u) => u.phone === v.phone);
  if (!targets.length) throw ApiError.bad('This account can no longer be reset. Please contact support.');
  log.info(`RESET step 3: SMS code OK, setting new password for ${targets.length} account(s) of ${mask.email(email)}`);
  const h = await hash(c.body.password);
  for (const u of targets) {
    await platform((t) => t.query('update tuitionhub.app_users set password_hash = $1, failed_logins = 0, locked_until = null, phone_verified = true, updated_at = now() where id = $2', [h, u.id]));
    await revokeAll(u.id);
    await audit(u.institution_id, u.id, u.name, 'PASSWORD_RESET', 'User', u.id, 'Password reset with SMS code', c.ip);
  }
  await rl.reset(`loginfail:e:${email}`);
  log.info('RESET done: password changed, all old sessions signed out');
  return { message: 'Password updated. Please sign in with your new password.' };
}, true);

// ================================================================== invitation / password links
type Invite = { id: string; institution_id: string | null; user_id: string | null; name: string; email: string; phone: string; roles: string[]; kind: string };
async function invite(token: unknown): Promise<Invite> {
  if (typeof token !== 'string' || token.length < 20) throw ApiError.bad('This link is invalid or has expired.');
  const r = await platform((t) => t.one<Invite>('select * from tuitionhub.invites where token_hash = $1 and accepted_at is null and revoked_at is null and expires_at > now()', [sha256(token)]));
  if (!r || !r.user_id) throw ApiError.bad('This link is invalid or has expired. Ask for a new one.');
  return r;
}

route('GET', '/auth/invites/:token', async (c) => {
  const inv = await invite(c.params.token);
  const org = inv.institution_id ? (await platform((t) => inst.find(t, inv.institution_id!))).name : await companyName();
  return { name: inv.name, email: inv.email, phoneMasked: mask.phone(inv.phone), roles: inv.roles, kind: inv.kind, organization: org };
}, true);

route('POST', '/auth/invites/:token/otp', async (c) => {
  const inv = await invite(c.params.token);
  log.info(`INVITE step 1: ${inv.kind} link opened for user ${mask.id(inv.user_id)}, SMS code requested`);
  await verifyCaptcha(c.body.captchaId, c.body.captchaCode);
  return sendOtp('ACCEPT_INVITE', inv.phone, inv.user_id, inv.institution_id, c.ip, { inviteId: inv.id });
}, true);

route('POST', '/auth/accept-invite', async (c) => {
  checkPassword(c.body.password, 'password');
  const inv = await invite(c.body.token);
  await rl.take(`otpverify:ip:${c.ip}`, 30, FAIL_WINDOW, 'Too many attempts. Please wait 15 minutes.');
  const v = await verifyOtp(c.body.otpToken, c.body.otpCode, 'ACCEPT_INVITE');
  log.info(`INVITE step 2: SMS code OK for user ${mask.id(inv.user_id)}`);
  if (v.context.inviteId !== inv.id || v.phone !== inv.phone) throw ApiError.bad('This code was sent for a different invitation. Please request a new code.');
  const h = await hash(c.body.password);
  await platform(async (t) => {
    const n = (await t.query('update tuitionhub.invites set accepted_at = now() where id = $1 and accepted_at is null', [inv.id])).rowCount;
    if (!n) throw ApiError.bad('This link was already used.');
    await t.query(`update tuitionhub.app_users set password_hash = $1, status = case when status = 'DISABLED' then status else 'ACTIVE' end,
      phone_verified = true, failed_logins = 0, locked_until = null, updated_at = now() where id = $2`, [h, inv.user_id]);
  });
  if (inv.kind === 'RESET') await revokeAll(inv.user_id!);
  const u = await getUser(inv.user_id!);
  await checkCanUse(u);
  log.info(`INVITE done: user ${mask.id(u.id)} ${inv.kind === 'RESET' ? 'set a new password' : 'activated the account'} and signed in`);
  await audit(u.institution_id, u.id, u.name, inv.kind === 'RESET' ? 'PASSWORD_RESET' : 'ACTIVATE', 'User', u.id, inv.kind === 'RESET' ? 'Password set from reset link' : 'Account activated', c.ip);
  return startSession(u, c);
}, true);

/** Creates an invite (new account) or reset link for an existing user and returns the full URL. */
export async function createLink(userId: string, kind: 'INVITE' | 'RESET', createdBy: string | null) {
  const u = await getUser(userId);
  const token = randomToken(32);
  const hours = kind === 'RESET' ? 24 : 24 * 7;
  await platform(async (t) => {
    await t.query('update tuitionhub.invites set revoked_at = now() where user_id = $1 and accepted_at is null and revoked_at is null', [u.id]);
    await t.query(`insert into tuitionhub.invites (institution_id, user_id, name, email, phone, roles, token_hash, expires_at, kind, created_by)
      values ($1,$2,$3,$4,$5,$6::text[],$7, now() + make_interval(hours => $8), $9, $10)`,
      [u.institution_id, u.id, u.name, u.email, u.phone, textArray(u.roles), sha256(token), hours, kind, createdBy]);
  });
  log.info(`LINK: ${kind} link created for user ${mask.id(userId)} (valid ${hours} h)`);
  return `${config().appUrl}/accept-invite?token=${token}`;
}
export { hash as hashPassword };
export type { Ctx };
