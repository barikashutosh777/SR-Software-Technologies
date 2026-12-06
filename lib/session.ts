import { config } from './config';
import { platform } from './db';
import { ApiError } from './errors';
import * as inst from './institutions';
import { issue } from './jwt';
import { log, mask } from './log';
import { forgetTokenVersion, type Ctx } from './router';
import { getUser, permsOf, userView, type UserRow } from './users';
import { randomToken, sha256, uuid } from './util';

/**
 * Sessions: short access token (JWT, kept in browser memory) + refresh token in an HttpOnly cookie,
 * stored only as SHA-256 and rotated on every use. A reused old token ends the whole session family.
 */
export async function accessToken(u: UserRow) {
  return issue({ userId: u.id, institutionId: u.institution_id, name: u.name, roles: u.roles, permissions: await permsOf(u) }, u.token_version);
}

async function insert(u: UserRow, token: string, family: string, c: Ctx) {
  const id = uuid();
  await platform((t) => t.query(`insert into tuitionhub.refresh_tokens (id, user_id, institution_id, token_hash, family_id, expires_at, user_agent, ip)
    values ($1,$2,$3,$4,$5, now() + make_interval(secs => $6), $7, $8)`, [id, u.id, u.institution_id, sha256(token), family, config().jwt.refreshTtlSec, c.userAgent, c.ip]));
  return id;
}

function cookie(value: string, maxAge: number) {
  const k = config().cookie;
  const parts = [`${k.name}=${value}`, `Path=${k.path}`, `Max-Age=${maxAge}`, 'HttpOnly', `SameSite=${k.sameSite}`];
  if (k.secure) parts.push('Secure');
  if (k.domain) parts.push(`Domain=${k.domain}`);
  return parts.join('; ');
}
const setCookie = (c: Ctx, v: string) => c.setCookies.push(cookie(v, config().jwt.refreshTtlSec));
const clearCookie = (c: Ctx) => c.setCookies.push(cookie('', 0));

export async function checkCanUse(u: UserRow) {
  if (u.status !== 'ACTIVE') throw ApiError.forbidden('Your account is not active. Contact your administrator.');
  if (u.institution_id) {
    const i = await platform((t) => inst.find(t, u.institution_id!));
    if (i.status === 'SUSPENDED') throw ApiError.forbidden('This institution is suspended. Please contact support.');
  }
}

export async function startSession(u: UserRow, c: Ctx) {
  const token = randomToken(32), family = uuid();
  await insert(u, token, family, c);
  await platform((t) => t.query('update tuitionhub.app_users set last_login_at = now(), failed_logins = 0, locked_until = null where id = $1', [u.id]));
  setCookie(c, token);
  log.info(`SESSION started: user=${mask.id(u.id)} session=${mask.id(family)} device=${(c.userAgent ?? '-').slice(0, 60)}`);
  const fresh = await getUser(u.id);
  return { accessToken: await accessToken(fresh), user: await userView(fresh) };
}

export async function refresh(c: Ctx) {
  if (c.header('x-requested-with') !== 'XMLHttpRequest') throw ApiError.forbidden('Request not allowed');
  const token = c.cookie(config().cookie.name);
  const expired = () => { clearCookie(c); return ApiError.unauthorized('Session expired. Please sign in again.'); };
  if (!token) throw expired();
  const rt = await platform((t) => t.one<{ id: string; user_id: string; family_id: string; expired: boolean; revoked: boolean }>(
    'select id, user_id, family_id, expires_at < now() as expired, revoked_at is not null as revoked from tuitionhub.refresh_tokens where token_hash = $1', [sha256(token)]));
  if (!rt) throw expired();
  if (rt.revoked) {
    log.warn(`SESSION: refresh token reuse detected for user ${mask.id(rt.user_id)} - ending session family ${mask.id(rt.family_id)}`);
    await revokeFamily(rt.family_id);
    throw expired();
  }
  if (rt.expired) throw expired();
  const u = await getUser(rt.user_id);
  await checkCanUse(u);
  const next = randomToken(32);
  const nextId = await insert(u, next, rt.family_id, c);
  const n = await platform(async (t) => (await t.query('update tuitionhub.refresh_tokens set revoked_at = now(), replaced_by = $1 where id = $2 and revoked_at is null', [nextId, rt.id])).rowCount);
  if (!n) { await revokeFamily(rt.family_id); throw expired(); }
  setCookie(c, next);
  log.debug(`SESSION refreshed: user=${mask.id(u.id)}`);
  return { accessToken: await accessToken(u) };
}

const revokeFamily = (f: string) => platform((t) => t.query('update tuitionhub.refresh_tokens set revoked_at = now() where family_id = $1 and revoked_at is null', [f]));

export async function logout(c: Ctx) {
  const token = c.cookie(config().cookie.name);
  if (token) await platform((t) => t.query(`update tuitionhub.refresh_tokens set revoked_at = now()
    where family_id = (select family_id from tuitionhub.refresh_tokens where token_hash = $1) and revoked_at is null`, [sha256(token)]));
  clearCookie(c);
  log.info('SESSION ended: user signed out');
}

/** Ends every session of the user (access tokens stop working on their next request). */
export async function revokeAll(userId: string) {
  await platform(async (t) => {
    await t.query('update tuitionhub.refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [userId]);
    await t.query('update tuitionhub.app_users set token_version = token_version + 1, updated_at = now() where id = $1', [userId]);
  });
  forgetTokenVersion(userId);
  log.info(`SESSION: all sessions of user ${mask.id(userId)} ended`);
}
export async function revokeInstitution(iid: string) {
  const ids = await platform((t) => t.q<{ id: string }>('select id from tuitionhub.app_users where institution_id = $1', [iid]));
  for (const { id } of ids) await revokeAll(id);
}
export async function revokeOthers(userId: string, c: Ctx) {
  const token = c.cookie(config().cookie.name);
  await platform((t) => t.query(`update tuitionhub.refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null
    and family_id is distinct from (select family_id from tuitionhub.refresh_tokens where token_hash = $2)`, [userId, token ? sha256(token) : '']));
}
