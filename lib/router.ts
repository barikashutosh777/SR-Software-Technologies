import { config } from './config';
import { platform } from './db';
import { ApiError, titleFor } from './errors';
import * as inst from './institutions';
import { parse, type AuthUser } from './jwt';
import { log, mask, requestStore, type RequestInfo } from './log';
import { settings } from './platformConfig';
import { addDays, isoDate, todayIst } from './util';

/** Request context passed to every handler. */
export type Ctx = {
  method: string; path: string; params: Record<string, string>; query: URLSearchParams; body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  ip: string; userAgent: string | null; header: (n: string) => string | null; cookie: (n: string) => string | null;
  user: AuthUser | null; setCookies: string[];
};
type Handler = (c: Ctx) => Promise<unknown>;
type Route = { method: string; re: RegExp; keys: string[]; handler: Handler; open: boolean };
const routes: Route[] = [];

/** open = no sign-in needed. */
export function route(method: string, pattern: string, handler: Handler, open = false) {
  const keys: string[] = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ method, re, keys, handler, open });
}

// ---------------------------------------------------------------- permission helpers
export function user(c: Ctx): AuthUser {
  if (!c.user) throw ApiError.unauthorized('Please sign in');
  return c.user;
}
export function requirePerm(c: Ctx, perm: string): AuthUser {
  const u = user(c);
  if (!u.permissions.includes(perm)) throw ApiError.forbidden('You do not have permission to do this');
  return u;
}
export function requireInstitution(c: Ctx): AuthUser & { institutionId: string } {
  const u = user(c);
  if (!u.institutionId) throw ApiError.forbidden('This action is for institution accounts');
  return u as AuthUser & { institutionId: string };
}

// ---------------------------------------------------------------- token version check (disabled user / signed out everywhere)
const tvCache = new Map<string, { at: number; v: number }>();
/** Forget the cached version so a sign-out-everywhere takes effect at once on this instance. */
export const forgetTokenVersion = (userId: string) => tvCache.delete(userId);
async function tokenCurrent(userId: string, tv: number) {
  const hit = tvCache.get(userId);
  if (hit && Date.now() - hit.at < 30_000) return hit.v === tv;
  const r = await platform((t) => t.one<{ token_version: number }>("select token_version from tuitionhub.app_users where id = $1 and status = 'ACTIVE'", [userId]));
  const v = r ? r.token_version : -1;
  tvCache.set(userId, { at: Date.now(), v });
  return v === tv;
}

// ---------------------------------------------------------------- subscription guard for institution work
const subCache = new Map<string, { at: number; status: string; until: string }>();
async function subscriptionGuard(c: Ctx) {
  const u = c.user;
  if (!u?.institutionId || /^\/(auth|public|platform|billing)(\/|$)/.test(c.path)) return;
  let s = subCache.get(u.institutionId);
  if (!s || Date.now() - s.at > 30_000) {
    const i = await platform((t) => inst.find(t, u.institutionId!));
    s = { at: Date.now(), status: i.status, until: i.valid_until };
    subCache.set(u.institutionId, s);
  }
  if (s.status === 'SUSPENDED') throw new ApiError(403, 'This institution is suspended. Please contact support.').with('code', 'INSTITUTION_SUSPENDED');
  const grace = Number((await settings()).expiryGraceDays) || 0;
  const expired = isoDate(addDays(new Date(s.until + 'T00:00:00Z'), grace)) < isoDate(todayIst());
  if (expired && !['GET', 'HEAD'].includes(c.method))
    throw new ApiError(402, 'Your plan has expired. Please renew from Subscription to make changes. Your data is safe.').with('code', 'SUBSCRIPTION_EXPIRED');
}

// ---------------------------------------------------------------- dispatcher
function headers(rid: string, origin: string | null) {
  const h = new Headers({
    'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Request-Id': rid, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  });
  if (origin && config().corsOrigins.includes(origin)) {
    h.set('Access-Control-Allow-Origin', origin); h.set('Access-Control-Allow-Credentials', 'true'); h.set('Vary', 'Origin');
    h.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    h.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With, Idempotency-Key, Accept'); h.set('Access-Control-Max-Age', '3600');
  }
  return h;
}

function parseCookies(h: string | null) {
  const out: Record<string, string> = {};
  for (const p of (h ?? '').split(';')) { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }
  return out;
}

export async function dispatch(req: Request, pathParts: string[]): Promise<Response> {
  const incoming = req.headers.get('x-request-id');
  const rid = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID().slice(0, 12);
  const info: RequestInfo = { rid };
  return requestStore.run(info, async () => {
    const start = Date.now();
    const origin = req.headers.get('origin');
    const h = headers(rid, origin);
    const path = '/' + pathParts.map(decodeURIComponent).join('/');
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
    let status = 200, body: unknown = {};
    const cookies = parseCookies(req.headers.get('cookie'));
    const c: Ctx = {
      method: req.method, path, params: {}, query: new URL(req.url).searchParams, body: {}, ip, userAgent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
      header: (n) => req.headers.get(n), cookie: (n) => cookies[n] ?? null, user: null, setCookies: [],
    };
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
      const r = routes.find((x) => x.method === req.method && x.re.test(path));
      if (!r) throw new ApiError(404, 'Not found');
      const m = r.re.exec(path)!;
      r.keys.forEach((k, i) => (c.params[k] = decodeURIComponent(m[i + 1])));
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const text = await req.text();
        if (text.length > 1_000_000) throw new ApiError(413, 'Request is too large');
        try { c.body = text ? JSON.parse(text) : {}; } catch { throw ApiError.bad('The request is not valid'); }
        if (c.body == null || typeof c.body !== 'object') c.body = {};
      }
      const auth = req.headers.get('authorization');
      if (auth?.startsWith('Bearer ')) {
        const p = await parse(auth.slice(7).trim());
        if (p && (await tokenCurrent(p.user.userId, p.tv))) {
          c.user = p.user;
          info.uid = mask.id(p.user.userId); info.fullUid = p.user.userId; info.userName = p.user.name;
        }
      }
      if (!r.open && !c.user) throw ApiError.unauthorized('Please sign in again');
      await subscriptionGuard(c);
      body = (await r.handler(c)) ?? {};
    } catch (e) {
      if (e instanceof ApiError) {
        status = e.status;
        body = { title: titleFor(status), status, detail: e.message, ...(Object.keys(e.errors).length ? { errors: e.errors } : {}), ...e.extra, requestId: rid };
        if (status >= 500) log.error(`Request failed: ${status} ${e.message}`);
        else log.info(`Request refused: ${status} ${e.message}${Object.keys(e.errors).length ? ' [' + Object.keys(e.errors).join(', ') + ']' : ''}`);
      } else {
        const pg = e as { code?: string; message?: string };
        if (pg?.code === '23505' || pg?.code === '23514' || pg?.code === '23503') {
          status = 409;
          body = { title: titleFor(409), status, detail: 'This conflicts with existing data (for example a duplicate email or reference)', requestId: rid };
          log.warn(`Data integrity violation: ${pg.message}`);
        } else {
          status = 500;
          body = { title: titleFor(500), status, detail: 'Something went wrong. Please try again.', requestId: rid };
          log.error(`Unhandled error (requestId ${rid})`, e);
        }
      }
    }
    for (const sc of c.setCookies) h.append('Set-Cookie', sc);
    const ms = Date.now() - start;
    const msg = `HTTP ${req.method} /api/v1${path} -> ${status} in ${ms} ms (ip ${ip})`;
    if (status >= 500) log.error(msg); else if (status >= 400) log.warn(msg); else log.info(msg);
    return new Response(JSON.stringify(body), { status, headers: h });
  });
}
