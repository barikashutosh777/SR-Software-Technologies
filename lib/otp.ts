import { config } from './config';
import { platform } from './db';
import { ApiError } from './errors';
import { log, mask } from './log';
import { check, hit } from './ratelimit';
import { twilio } from './twilio';
import { isUuid, normalizePhone, uuid } from './util';

/** SMS one-time codes. A challenge ties the code to one purpose, phone and user, so a reset code can't log anyone in. */
export type Purpose = 'REGISTER' | 'LOGIN' | 'RESET_PASSWORD' | 'ACCEPT_INVITE' | 'VERIFY_PHONE';
export type Sent = { otpToken: string; phoneMasked: string; resendAfter: number; expiresIn: number };
export type Verified = { id: string; purpose: Purpose; phone: string; userId: string | null; institutionId: string | null; context: Record<string, unknown> };

export const normalize = (raw: unknown) => normalizePhone(raw, config().otp.defaultCountryCode);

export async function sendOtp(purpose: Purpose, phone: string, userId: string | null, institutionId: string | null, ip: string, context: Record<string, unknown> = {}): Promise<Sent> {
  const o = config().otp;
  log.info(`OTP send: purpose=${purpose} to=${mask.phone(phone)} user=${mask.id(userId)}`);
  await check(`otp:phone10:${phone}`, o.maxPerPhonePer10Min, 600, 'Too many codes sent to this number. Please wait 10 minutes.');
  await check(`otp:phoneday:${phone}`, o.maxPerPhonePerDay, 86400, 'Daily limit of codes for this number reached. Please try tomorrow.');
  await check(`otp:ip:${ip}`, o.maxPerIpPerHour, 3600, 'Too many codes requested. Please try again later.');
  await check(`otp:cool:${phone}:${purpose}`, 1, o.resendAfterSec, 'Please wait a few seconds before requesting another code.');

  const id = uuid();
  await twilio.start(phone, id);
  await hit(`otp:phone10:${phone}`, `otp:phoneday:${phone}`, `otp:ip:${ip}`, `otp:cool:${phone}:${purpose}`);
  await platform(async (t) => {
    await t.query('update tuitionhub.otp_challenges set consumed_at = now() where phone = $1 and purpose = $2 and consumed_at is null and verified_at is null', [phone, purpose]);
    await t.query(`insert into tuitionhub.otp_challenges (id, purpose, phone, user_id, institution_id, provider, code_hash, max_attempts, expires_at, created_ip, context)
      values ($1, $2, $3, $4, $5, $6, null, $7, now() + make_interval(secs => $8), $9, $10::jsonb)`,
      [id, purpose, phone, userId, institutionId, twilio.name, o.maxAttempts, o.ttlSec, ip, JSON.stringify(context)]);
  });
  log.info(`OTP sent: challenge=${mask.id(id)} purpose=${purpose} to=${mask.phone(phone)} via ${twilio.name} (valid ${o.ttlSec}s)`);
  return { otpToken: id, phoneMasked: mask.phone(phone), resendAfter: o.resendAfterSec, expiresIn: o.ttlSec };
}

type Row = { id: string; purpose: Purpose; phone: string; user_id: string | null; institution_id: string | null; provider: string; attempts: number; max_attempts: number; expired: boolean; verified: boolean; consumed: boolean; context: Record<string, unknown> };
async function load(token: unknown): Promise<Row> {
  if (!isUuid(token)) throw ApiError.bad('Verification not found. Please start again.');
  const r = await platform((t) => t.one<Row>(`select id, purpose, phone, user_id, institution_id, provider, attempts, max_attempts, expires_at < now() as expired,
    verified_at is not null as verified, consumed_at is not null as consumed, context from tuitionhub.otp_challenges where id = $1`, [token]));
  if (!r) throw ApiError.bad('Verification not found. Please start again.');
  return r;
}

export async function resendOtp(token: unknown, ip: string): Promise<Sent> {
  const r = await load(token);
  log.info(`OTP resend requested: challenge=${mask.id(r.id)} purpose=${r.purpose}`);
  if (r.consumed) throw ApiError.bad('This verification has finished. Please start again.');
  return sendOtp(r.purpose, r.phone, r.user_id, r.institution_id, ip, r.context);
}

export async function verifyOtp(token: unknown, code: unknown, expected: Purpose): Promise<Verified> {
  const c = typeof code === 'string' ? code.trim() : String(code ?? '');
  if (!/^\d{4,8}$/.test(c)) throw ApiError.bad('Enter the code sent by SMS', 'otpCode', 'Enter the code');
  const r = await load(token);
  log.info(`OTP verify: challenge=${mask.id(r.id)} purpose=${r.purpose} attempt ${r.attempts + 1}/${r.max_attempts}`);
  if (r.purpose !== expected) throw ApiError.bad('This code is not valid here. Please start again.');
  if (r.consumed || r.verified) throw ApiError.bad('This code was already used. Please request a new one.', 'otpCode', 'Already used');
  if (r.expired) throw ApiError.bad('The code has expired. Please request a new one.', 'otpCode', 'Expired');
  if (r.attempts >= r.max_attempts) throw ApiError.bad('Too many wrong codes. Please request a new one.', 'otpCode', 'Too many attempts');
  const ok = r.provider === twilio.name && (await twilio.check(r.phone, c, r.id));
  await platform((t) => t.query(ok
    ? 'update tuitionhub.otp_challenges set verified_at = now(), consumed_at = now(), attempts = attempts + 1 where id = $1 and consumed_at is null'
    : 'update tuitionhub.otp_challenges set attempts = attempts + 1 where id = $1', [r.id]));
  if (!ok) {
    const left = r.max_attempts - r.attempts - 1;
    log.warn(`OTP wrong code: challenge=${mask.id(r.id)} attempts left ${left}`);
    throw ApiError.bad(left > 0 ? `Wrong code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong codes. Please request a new one.', 'otpCode', 'Wrong code');
  }
  log.info(`OTP verified: challenge=${mask.id(r.id)} purpose=${r.purpose}`);
  return { id: r.id, purpose: r.purpose, phone: r.phone, userId: r.user_id, institutionId: r.institution_id, context: r.context ?? {} };
}

export const otpRequired = (s: Sent) => ({ otpRequired: true, ...s });
