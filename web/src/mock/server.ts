/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * DEMO ONLY: a tiny in-browser API that mirrors the Spring Boot REST contract so the UI can run
 * without a backend. Enabled with VITE_USE_MOCK=true. It enforces tenant isolation and permissions
 * the same way the real API must.
 */
import { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig, type AxiosResponse } from 'axios';
import type { DashboardStats, FeeCharge, Institution, LedgerEntry, Module, Page, Role, Student, User } from '@/types';
import { MODULES, PERMISSION_MODULE, withDependencies } from '@/lib/modules';
import { P } from '@/lib/permissions';
import { daysBetween, toISODate } from '@/lib/format';
import { normalizePhone } from '@/lib/contact';
import { gradeOf } from '@/lib/grade';
import { load, save, uid, recordPayment, nextSeq, ROLE_PERMS, DB_KEY, computePayslip, isWorkingDay, monthDates, type DB, type MockUser, type MockCharge } from './db';

let db: DB = load();
const tokens = new Map<string, string>(); // accessToken -> userId
const REFRESH_KEY = 'th_mock_refresh'; // simulates the HttpOnly refresh cookie (demo only)

class HttpErr extends Error {
  extra?: Record<string, unknown>;
  constructor(public status: number, public detail: string, public errors?: Record<string, string>) { super(detail); }
}
const bad = (detail: string, errors?: Record<string, string>) => new HttpErr(400, detail, errors);
const notFound = (what = 'Resource') => new HttpErr(404, `${what} not found`);

interface Ctx { params: Record<string, string>; query: Record<string, any>; body: any; user: MockUser | null; iid: string; ip: string }
type Handler = (c: Ctx) => any | Promise<any>;
interface Route { method: string; re: RegExp; keys: string[]; perm?: string | null; handler: Handler }
const routes: Route[] = [];

/** perm: undefined = authenticated, null = public, string = permission required */
function route(method: string, path: string, perm: string | null | undefined, handler: Handler) {
  const keys: string[] = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, perm, handler });
}

const now = () => new Date().toISOString();
const today = () => toISODate();
const r2 = (n: number) => Math.round(n * 100) / 100;
const tenant = <X extends { iid: string }>(list: X[], c: Ctx) => list.filter((x) => x.iid === c.iid);
function find<X extends { id: string; iid: string }>(list: X[], id: string, c: Ctx, what: string): X {
  const x = list.find((i) => i.id === id && i.iid === c.iid); // tenant check on every lookup
  if (!x) throw notFound(what);
  return x;
}
function page<X>(list: X[], q: Record<string, any>): Page<X> {
  const size = Math.min(Number(q.size ?? 20), 100); const p = Math.max(Number(q.page ?? 0), 0);
  return { content: list.slice(p * size, p * size + size), page: p, size, totalElements: list.length, totalPages: Math.max(1, Math.ceil(list.length / size)) };
}
function audit(c: Ctx, action: string, entity: string, entityId: string, summary: string) {
  db.audit.unshift({ id: uid('aud'), iid: c.iid, at: now(), userName: c.user?.name ?? 'Public', action, entity, entityId, summary, ip: c.ip });
}
function require(cond: unknown, msg: string, field?: string) { if (!cond) throw bad(msg, field ? { [field]: msg } : undefined); }

/** Subscription status is always computed, never trusted from storage. */
function subStatus(i: Institution) {
  if (i.status === 'SUSPENDED') return 'SUSPENDED' as const;
  if (i.subscription.validUntil < toISODate()) return 'EXPIRED' as const;
  return i.subscription.isTrial ? 'TRIAL' as const : 'ACTIVE' as const;
}
function usageOf(id: string) {
  const lastAudit = db.audit.find((a) => a.iid === id);
  return { students: db.students.filter((s) => s.iid === id).length, staff: db.staff.filter((s) => s.iid === id).length, hostels: db.hostels.filter((h) => h.iid === id).length, beds: db.beds.filter((b) => b.iid === id).length, payments: db.payments.filter((p) => p.iid === id).length, users: db.users.filter((u) => u.iid === id).length, lastActivityAt: lastAudit?.at };
}
function instView(i: Institution, withUsage = false): Institution {
  const status = subStatus(i);
  return { ...i, settings: { ...i.settings, hostelEnabled: i.subscription.modules.includes('HOSTEL') }, subscription: { ...i.subscription, status }, trialEndsAt: i.subscription.isTrial ? i.subscription.validUntil : undefined, studentCount: db.students.filter((s) => s.iid === i.id).length, ...(withUsage ? { usage: usageOf(i.id) } : {}) };
}
function publicUser(u: MockUser): User {
  const inst = u.iid ? db.institutions.find((i) => i.id === u.iid) ?? null : null;
  let perms = [...new Set(u.roles.flatMap((r) => ROLE_PERMS[r]))];
  if (inst?.settings.teachersCanRecordPayments && u.roles.includes('TEACHER')) perms.push(P.PAYMENT_RECORD);
  // Permissions of modules not in the institution's plan are removed.
  if (inst) perms = perms.filter((p) => { const m = PERMISSION_MODULE[p]; return !m || inst.subscription.modules.includes(m); });
  // Anyone with a staff record gets self-service (when the Staff module is on).
  const staff = inst ? db.staff.find((s) => s.iid === inst.id && s.email.toLowerCase() === u.email.toLowerCase()) : undefined;
  if (staff && inst?.subscription.modules.includes('STAFF') && !perms.includes(P.SELF_SERVICE)) perms.push(P.SELF_SERVICE);
  const pf = db.platform;
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, roles: u.roles, permissions: perms, status: u.status, institution: inst ? instView(inst) : null, lastLoginAt: u.lastLoginAt, staffId: staff?.id ?? null,
    platform: { companyName: pf.companyName, supportEmail: pf.supportEmail, supportPhone: pf.supportPhone, announcement: pf.announcement.active ? pf.announcement : null } };
}
function issue(u: MockUser) {
  const token = `mock.${uid('at')}`;
  tokens.set(token, u.id);
  sessionStorage.setItem(REFRESH_KEY, u.id);
  return { accessToken: token, user: publicUser(u) };
}
const studentName = (s: Student) => `${s.firstName} ${s.lastName}`;
const className = (id: string) => db.classes.find((c) => c.id === id)?.name ?? '-';
const dueOf = (c: FeeCharge) => (c.status === 'CANCELLED' ? 0 : r2(c.amount - c.discountAmount - c.paidAmount));
const studentDue = (sid: string) => r2(db.charges.filter((c) => c.studentId === sid).reduce((s, c) => s + dueOf(c), 0));
const advanceOf = (sid: string) => db.payments.filter((p) => p.studentId === sid && p.status === 'ACTIVE').reduce((s, p) => s + (p.advanceAmount ?? 0), 0);

function enrichStudent(s: Student & { iid: string }) {
  const alloc = db.allocations.find((a) => a.studentId === s.id && a.status === 'ACTIVE');
  const { iid: _iid, ...rest } = s; void _iid;
  return { ...rest, className: className(s.classId), sectionName: db.classes.find((c) => c.id === s.classId)?.sections.find((x) => x.id === s.sectionId)?.name, totalDue: r2(studentDue(s.id) - advanceOf(s.id)), hostelBed: alloc ? `${alloc.hostelName} / ${alloc.roomNo}-${alloc.bedLabel}` : null };
}

function ledger(sid: string) {
  const charges = db.charges.filter((c) => c.studentId === sid);
  const pays = db.payments.filter((p) => p.studentId === sid);
  const ev: Omit<LedgerEntry, 'balance'>[] = [];
  charges.forEach((c) => {
    ev.push({ id: c.id + '_c', date: c.dueDate, type: c.status === 'CANCELLED' ? 'CANCELLED' : 'CHARGE', description: c.description + (c.status === 'CANCELLED' ? ` (cancelled: ${c.cancelReason ?? ''})` : ''), debit: c.status === 'CANCELLED' ? 0 : c.amount, credit: 0, refId: c.id });
    if (c.discountAmount > 0 && c.status !== 'CANCELLED') ev.push({ id: c.id + '_d', date: c.dueDate, type: 'DISCOUNT', description: `Discount on ${c.feeHeadName}`, debit: 0, credit: c.discountAmount, refId: c.id });
  });
  pays.forEach((p) => ev.push({ id: p.id, date: p.paidOn, type: p.status === 'VOID' ? 'VOID' : 'PAYMENT', description: `${p.mode.replace('_', ' ')} payment, receipt ${p.receiptNo}${p.status === 'VOID' ? ` (VOID: ${p.voidReason})` : ''}`, debit: 0, credit: p.status === 'VOID' ? 0 : p.amount, refId: p.id }));
  ev.sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'PAYMENT' ? 1 : -1));
  let bal = 0;
  const entries: LedgerEntry[] = ev.map((e) => { bal = r2(bal + e.debit - e.credit); return { ...e, balance: bal }; });
  const live = charges.filter((c) => c.status !== 'CANCELLED');
  const totalCharged = r2(live.reduce((s, c) => s + c.amount, 0));
  const totalDiscount = r2(live.reduce((s, c) => s + c.discountAmount, 0));
  const totalPaid = r2(pays.filter((p) => p.status === 'ACTIVE').reduce((s, p) => s + p.amount, 0));
  const strip = ({ iid: _i, allocationId: _a, ...x }: MockCharge) => { void _i; void _a; return x; };
  return { studentId: sid, totalCharged, totalDiscount, totalPaid, balance: r2(totalCharged - totalDiscount - totalPaid), entries: entries.reverse(), openCharges: live.filter((c) => dueOf(c) > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map(strip) };
}

function bedOccupancy(bedId: string) {
  const a = db.allocations.find((x) => x.bedId === bedId && x.status === 'ACTIVE');
  if (!a) return null;
  const s = db.students.find((x) => x.id === a.studentId)!;
  const ch = db.charges.filter((c) => c.allocationId === a.id && c.status !== 'CANCELLED');
  const charged = r2(ch.reduce((t, c) => t + c.amount - c.discountAmount, 0));
  const paid = r2(ch.reduce((t, c) => t + c.paidAmount, 0));
  return { allocationId: a.id, studentId: s.id, studentName: studentName(s), admissionNo: s.admissionNo, className: className(s.classId), phone: s.phone, gender: s.gender, guardianPhone: s.guardians.find((g) => g.isPrimary)?.phone, startDate: a.startDate, plannedEndDate: a.plannedEndDate, monthlyRent: a.monthlyRent, deposit: a.deposit, charged, paid, due: r2(charged - paid) };
}
const roomWithBeds = (r: any) => ({ ...r, beds: db.beds.filter((b) => b.roomId === r.id).sort((a, b) => a.label.localeCompare(b.label)).map((b) => ({ ...b, occupancy: bedOccupancy(b.id) })) });
const hostelStats = (hid: string) => {
  const beds = db.beds.filter((b) => db.rooms.find((r) => r.id === b.roomId)?.hostelId === hid);
  return { totalBeds: beds.length, occupiedBeds: beds.filter((b) => db.allocations.some((a) => a.bedId === b.id && a.status === 'ACTIVE')).length };
};

// ------------------------------------------------------------------ auth (captcha + SMS codes, same contract as the Java API)
/** Demo stand-ins for server-side state that is never stored in the browser DB. */
const captchas = new Map<string, { code: string; exp: number }>();
interface MockOtp { purpose: string; phone: string; userId?: string; iid?: string | null; code: string; attempts: number; exp: number; used: boolean; ctx: Record<string, string> }
const otps = new Map<string, MockOtp>();
const loginFails = new Map<string, number>();
const OTP_ROLES: Role[] = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'COMPANY_SUPPORT', 'COMPANY_ACCOUNTS', 'INSTITUTION_ADMIN'];
const e164 = (p?: string) => { const d = String(p ?? '').replace(/\D/g, ''); return d.length === 10 ? `+91${d}` : d.length === 12 && d.startsWith('91') ? `+${d}` : d ? `+${d}` : ''; };
const maskPhone = (p?: string) => { const d = e164(p).slice(-10); return d.length === 10 ? `+91 ${d.slice(0, 2)}•••••${d.slice(7)}` : '••••'; };

function captchaSvg(code: string) {
  const rnd = (n: number) => Math.floor(Math.random() * n);
  const digits = [...code].map((ch, i) => `<text x="${20 + i * 27}" y="${44 + rnd(10)}" font-size="${30 + rnd(8)}" font-family="Verdana,Georgia,monospace" font-weight="bold" fill="rgb(${30 + rnd(70)},${40 + rnd(70)},${110 + rnd(110)})" transform="rotate(${rnd(30) - 15} ${30 + i * 27} 40)">${ch}</text>`).join('');
  const lines = Array.from({ length: 4 }, () => `<line x1="${rnd(60)}" y1="${rnd(72)}" x2="${150 + rnd(70)}" y2="${rnd(72)}" stroke="rgb(${80 + rnd(120)},${80 + rnd(120)},${80 + rnd(120)})" stroke-width="${1 + rnd(2)}"/>`).join('');
  const dots = Array.from({ length: 140 }, () => `<rect x="${rnd(224)}" y="${rnd(72)}" width="2" height="2" fill="rgb(${150 + rnd(90)},${150 + rnd(90)},${150 + rnd(90)})"/>`).join('');
  return `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="224" height="72" viewBox="0 0 224 72"><rect width="224" height="72" fill="#f5f7fa"/>${dots}${digits}${lines}</svg>`)}`;
}
function checkCaptcha(id?: string, code?: string) {
  const c = id ? captchas.get(id) : undefined;
  if (id) captchas.delete(id); // single use
  const err = (m: string) => Object.assign(bad(m, { captcha: m }), { extra: { captchaRequired: true } });
  if (!id || !code) throw err('Please type the number shown in the picture');
  if (!c || c.exp < Date.now()) throw err('The picture expired. Please type the new number.');
  if (c.code !== String(code).trim()) throw err('The number does not match the picture. Please try again.');
}
function sendOtp(purpose: string, phone: string, user?: MockUser, ctx: Record<string, string> = {}) {
  const recent = [...otps.values()].filter((o) => o.phone === e164(phone) && o.exp - 600_000 > Date.now() - 600_000).length;
  if (recent >= 3) throw new HttpErr(429, 'Too many codes sent to this number. Please wait 10 minutes.');
  for (const o of otps.values()) if (o.phone === e164(phone) && o.purpose === purpose) o.used = true;
  const token = crypto.randomUUID();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  otps.set(token, { purpose, phone: e164(phone), userId: user?.id, iid: user?.iid, code, attempts: 0, exp: Date.now() + 600_000, used: false, ctx });
  return { otpToken: token, phoneMasked: maskPhone(phone), resendAfter: 30, expiresIn: 600, devCode: code };
}
function verifyOtp(token: string, code: string, purpose: string): MockOtp {
  const o = otps.get(token);
  if (!/^\d{6}$/.test(String(code ?? ''))) throw bad('Enter the code sent by SMS', { otpCode: 'Enter the code' });
  if (!o || o.purpose !== purpose) throw bad('Verification not found. Please start again.');
  if (o.used) throw bad('This code was already used. Please request a new one.', { otpCode: 'Already used' });
  if (o.exp < Date.now()) throw bad('The code has expired. Please request a new one.', { otpCode: 'Expired' });
  if (o.attempts >= 5) throw bad('Too many wrong codes. Please request a new one.', { otpCode: 'Too many attempts' });
  o.attempts++;
  if (o.code !== String(code)) { const left = 5 - o.attempts; throw bad(left > 0 ? `Wrong code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong codes. Please request a new one.', { otpCode: 'Wrong code' }); }
  o.used = true;
  return o;
}
const inviteLink = (u: MockUser) => { const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, ''); db.resetTokens[token] = u.id; return `${location.origin}/accept-invite?token=${token}`; };

route('GET', '/auth/captcha', null, () => {
  const id = crypto.randomUUID(); const code = String(Math.floor(100000 + Math.random() * 900000));
  captchas.set(id, { code, exp: Date.now() + 180_000 });
  return { captchaId: id, image: captchaSvg(code), expiresInSeconds: 180 };
});
route('POST', '/auth/login', null, ({ body }) => {
  let slug = String(body.institutionSlug ?? '').toLowerCase();
  const email = String(body.email ?? '').toLowerCase().trim();
  if ((loginFails.get(email) ?? 0) >= 3) checkCaptcha(body.captchaId, body.captchaCode);
  // One login page for everyone: without an institution code, find the account by email + password.
  if (!slug) {
    const matches = db.users.filter((x) => x.email === email && x.password === body.password && x.status !== 'DISABLED' && !(x.lockedUntil && x.lockedUntil > Date.now()));
    if (matches.length > 1) throw Object.assign(new HttpErr(409, 'This email is used in more than one institution. Choose one.'), { extra: { code: 'CHOOSE_INSTITUTION', institutions: matches.map((m) => { const i = db.institutions.find((x) => x.id === m.iid); return i ? { slug: i.slug, name: i.name } : { slug: 'platform', name: db.platform.companyName }; }) } });
    const any = matches[0] ?? db.users.find((x) => x.email === email);
    slug = any ? (any.iid ? db.institutions.find((i) => i.id === any.iid)?.slug ?? '' : 'platform') : '';
  }
  const inst = db.institutions.find((i) => i.slug === slug);
  const u = db.users.find((x) => x.email === email && (slug === 'platform' ? x.iid === null : x.iid === inst?.id));
  // Same generic message for unknown user and wrong password (no user enumeration).
  if (!u || u.password !== body.password) {
    if (u) { u.failed++; if (u.failed >= 5) { u.lockedUntil = Date.now() + 15 * 60_000; u.failed = 0; } }
    const n = (loginFails.get(email) ?? 0) + 1; loginFails.set(email, n);
    throw Object.assign(new HttpErr(401, 'Invalid email or password'), n >= 3 ? { extra: { captchaRequired: true } } : {});
  }
  if (u.lockedUntil && u.lockedUntil > Date.now()) throw new HttpErr(429, 'Account temporarily locked after repeated failed attempts. Try again later or reset your password.');
  if (u.status === 'INVITED') throw new HttpErr(403, 'Please activate your account using the invitation link first.');
  if (u.status === 'DISABLED') throw new HttpErr(403, 'Your account is not active. Contact your administrator.');
  if (inst && inst.status === 'SUSPENDED') throw new HttpErr(403, 'This institution is suspended. Please contact support.');
  loginFails.delete(email); u.failed = 0;
  if (u.roles.some((r) => OTP_ROLES.includes(r))) return { otpRequired: true, ...sendOtp('LOGIN', u.phone ?? '', u) };
  u.lastLoginAt = now();
  return issue(u);
});
route('POST', '/auth/login/verify', null, ({ body }) => {
  const o = verifyOtp(body.otpToken, body.otpCode, 'LOGIN');
  const u = db.users.find((x) => x.id === o.userId);
  if (!u || u.status !== 'ACTIVE') throw new HttpErr(403, 'Your account is not active. Contact your administrator.');
  u.lastLoginAt = now();
  return issue(u);
});
route('POST', '/auth/otp/send', null, ({ body }) => {
  if (body.purpose !== 'REGISTER') throw bad('This code type cannot be requested here');
  if (!/^[6-9]\d{9}$/.test(String(body.phone ?? '').replace(/\D/g, '').slice(-10))) throw bad('Enter a valid 10-digit mobile number', { phone: 'Invalid mobile number' });
  checkCaptcha(body.captchaId, body.captchaCode);
  return sendOtp('REGISTER', body.phone);
});
route('POST', '/auth/otp/resend', null, ({ body }) => {
  const o = otps.get(body.otpToken); if (!o) throw bad('Verification not found. Please start again.');
  const u = db.users.find((x) => x.id === o.userId);
  return sendOtp(o.purpose, o.phone, u, o.ctx);
});
route('POST', '/auth/refresh', null, () => {
  const id = sessionStorage.getItem(REFRESH_KEY);
  const u = db.users.find((x) => x.id === id && x.status === 'ACTIVE');
  if (!u) throw new HttpErr(401, 'Session expired');
  return { accessToken: issue(u).accessToken };
});
route('GET', '/auth/me', undefined, ({ user }) => publicUser(user!));
route('POST', '/auth/logout', null, () => { sessionStorage.removeItem(REFRESH_KEY); return {}; });
route('POST', '/auth/forgot-password', null, ({ body }) => {
  const email = String(body.email ?? '').toLowerCase().trim();
  require(/^\S+@\S+\.\S+$/.test(email), 'Enter a valid email', 'email');
  checkCaptcha(body.captchaId, body.captchaCode);
  const slug = String(body.institutionSlug ?? '');
  const inst = db.institutions.find((i) => i.slug === slug);
  const u = db.users.find((x) => x.email === email && x.status === 'ACTIVE' && (!slug || (slug === 'platform' ? x.iid === null : x.iid === inst?.id)));
  const message = 'If an account exists for this email, we have sent a 6-digit code to its registered mobile number.';
  if (!u) return { otpToken: crypto.randomUUID(), resendAfter: 30, expiresIn: 600, message };
  const { phoneMasked: _m, ...sent } = sendOtp('RESET_PASSWORD', u.phone ?? '', u, { email }); void _m;
  return { ...sent, message };
});
route('POST', '/auth/reset-password', null, ({ body }) => {
  require(String(body.password ?? '').length >= 8, 'Password must be at least 8 characters', 'password');
  const o = verifyOtp(body.otpToken, body.otpCode, 'RESET_PASSWORD');
  const u = db.users.find((x) => x.id === o.userId); if (!u) throw bad('This account can no longer be reset.');
  u.password = body.password; u.failed = 0; u.lockedUntil = undefined;
  return { message: 'Password updated. Please sign in with your new password.' };
});
const inviteOf = (token: string) => {
  const u = db.users.find((x) => x.id === db.resetTokens[token]);
  if (!u) throw bad('This link is invalid or has expired. Ask for a new one.');
  return u;
};
route('GET', '/auth/invites/:token', null, ({ params }) => {
  const u = inviteOf(params.token!);
  const org = u.iid ? db.institutions.find((i) => i.id === u.iid)?.name ?? '' : db.platform.companyName;
  return { name: u.name, email: u.email, phoneMasked: maskPhone(u.phone), roles: u.roles, kind: u.status === 'INVITED' ? 'INVITE' : 'RESET', organization: org };
});
route('POST', '/auth/invites/:token/otp', null, ({ params, body }) => {
  const u = inviteOf(params.token!);
  checkCaptcha(body.captchaId, body.captchaCode);
  const { otpRequired: _o, ...r } = { otpRequired: true, ...sendOtp('ACCEPT_INVITE', u.phone ?? '', u, { invite: params.token! }) }; void _o;
  return r;
});
route('POST', '/auth/accept-invite', null, ({ body }) => {
  const u = inviteOf(body.token);
  require(String(body.password ?? '').length >= 8, 'Password must be at least 8 characters', 'password');
  const o = verifyOtp(body.otpToken, body.otpCode, 'ACCEPT_INVITE');
  if (o.ctx.invite !== body.token) throw bad('This code was sent for a different invitation. Please request a new code.');
  u.password = body.password; if (u.status === 'INVITED') u.status = 'ACTIVE'; delete db.resetTokens[body.token];
  u.lastLoginAt = now();
  return issue(u);
});
route('POST', '/auth/change-password', undefined, ({ user, body }) => {
  if (user!.password !== body.currentPassword) throw bad('Current password is incorrect', { currentPassword: 'Current password is incorrect' });
  user!.password = body.newPassword; return { message: 'Password changed. Other devices have been signed out.' };
});

// ------------------------------------------------------------------ public
route('GET', '/public/institutions/:slug/branding', null, ({ params }) => {
  if (params.slug === 'platform') return { slug: 'platform', name: db.platform.companyName, branding: { primaryColor: '#0F172A', secondaryColor: '#2563EB', tagline: 'App owner console', logoUrl: db.platform.logoUrl } };
  const i = db.institutions.find((x) => x.slug === params.slug && x.status !== 'SUSPENDED');
  if (!i) throw notFound('Institution');
  return { slug: i.slug, name: i.name, branding: i.branding };
});
route('GET', '/public/institutions/slug-available', null, ({ query }) => ({ available: !db.institutions.some((i) => i.slug === query.slug) && query.slug !== 'platform' }));
route('POST', '/public/institutions/register', null, ({ body }) => {
  require(body.acceptTerms, 'You must accept the terms');
  const email = String(body.email ?? '').toLowerCase().trim();
  if (db.users.some((u) => u.email === email && u.iid)) throw bad('This email is already registered. Please sign in instead.', { email: 'Already registered' });
  const o = verifyOtp(body.otpToken, body.otpCode, 'REGISTER');
  if (o.phone !== e164(body.phone)) throw bad('The code was sent to a different number. Please verify this number.', { phone: 'Not verified' });
  const plan = db.plans.find((p) => p.id === body.planId && p.isActive) ?? db.plans.find((p) => p.id === db.platform.defaultPlanId) ?? db.plans.find((p) => p.isDefault)!;
  const offer = body.offerCode ? findOffer(String(body.offerCode), plan.id) : null;
  if (body.offerCode && !offer) throw bad('This offer code is not valid or has expired', { offerCode: 'Invalid code' });
  const trialDays = (db.platform.defaultTrialDays || plan.trialDays) + (offer?.extraFreeDays ?? 0);
  const base = String(body.institutionName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'institute';
  let slug = base; let n = 1;
  while (db.institutions.some((i) => i.slug === slug) || slug === 'platform') slug = `${base}-${++n}`;
  const id = createInstitution({ name: String(body.institutionName).trim(), type: body.type, email, phone: body.phone, city: body.city, planId: plan.id, trialDays, slug });
  if (offer) db.subEvents.unshift({ id: uid('sev'), institutionId: id, at: now(), type: 'FREE_PERIOD', description: `Offer ${offer.code} applied at signup: ${offer.extraFreeDays} extra free days`, by: 'System' });
  const user = { id: uid('u'), iid: id, name: String(body.ownerName).trim(), email, roles: ['INSTITUTION_ADMIN', 'TEACHER'] as Role[], permissions: [], status: 'ACTIVE' as const, password: body.password, failed: 0, phone: body.phone };
  db.users.push(user);
  db.staff.push({ id: uid('stf'), iid: id, employeeCode: 'EMP001', name: user.name, gender: 'OTHER', phone: body.phone, email, staffType: 'TEACHING', designation: 'Owner', status: 'ACTIVE', loginStatus: 'ACTIVE', assignments: [], salary: { basic: 0, allowances: [], deductions: [] }, leaveBalance: { CASUAL: 0, SICK: 0, EARNED: 0, UNPAID: 0 } });
  nextSeq(db, `emp_${id}`);
  // Signed in straight away so the owner lands in the setup wizard.
  return { slug, trialDays, validUntil: db.institutions.find((i) => i.id === id)!.subscription.validUntil, message: 'Welcome! Your free trial has started.', ...issue(user as MockUser) };
});
function createInstitution(b: { name: string; type: any; email: string; phone: string; city: string; planId?: string; trialDays: number; slug?: string }): string {
  let slug = b.slug;
  if (!slug) { const base = String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'institute'; slug = base; let n = 1; while (db.institutions.some((i) => i.slug === slug)) slug = `${base}-${++n}`; }
  const id = uid('inst');
  const plan = db.plans.find((p) => p.id === b.planId) ?? db.plans.find((p) => p.isDefault) ?? db.plans[0]!;
  const validUntil = toISODate(new Date(Date.now() + Number(b.trialDays || plan.trialDays) * 86_400_000));
  db.institutions.push({
    id, slug, name: b.name, type: b.type, email: b.email, phone: b.phone, city: b.city, status: 'ACTIVE', setupCompleted: false, setupStep: 0, createdAt: now(),
    branding: { primaryColor: '#1E3A8A', secondaryColor: '#F59E0B', tagline: '', logoUrl: null, bannerUrl: null, receiptFooter: '' },
    settings: { hostelEnabled: plan.modules.includes('HOSTEL'), hostelEndingSoonDays: 15, receiptPrefix: slug.replace(/-/g, '').slice(0, 3).toUpperCase(), teachersCanRecordPayments: false, lateFeeEnabled: false, staffSelfAttendance: true, unmarkedDaysAsPresent: false, weeklyOff: [0], defaultShift: { start: '09:00', end: '17:00', graceMinutes: 10 }, lateRule: { enabled: true, latesPerHalfDay: 3 }, attendanceRetentionMonths: 6 },
    subscription: { planId: plan.id, planName: plan.name, modules: [...plan.modules], isTrial: true, validUntil, status: 'TRIAL', maxStudents: plan.maxStudents ?? null, maxStaff: plan.maxStaff ?? null, notes: '' },
  });
  db.subEvents.push({ id: uid('sev'), institutionId: id, at: now(), type: 'CREATED', description: `Registered on ${plan.name} with ${b.trialDays || plan.trialDays} days free`, by: 'System', validUntil });
  const year = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  db.years.push({ id: uid('yr'), iid: id, name: `${year}-${String(year + 1).slice(2)}`, startDate: `${year}-04-01`, endDate: `${year + 1}-03-31`, isCurrent: true });
  for (const [name, frequency, system] of [['Admission Fee', 'ONE_TIME', false], ['Tuition Fee', 'MONTHLY', false], ['Exam Fee', 'YEARLY', false], ['Hostel Rent', 'MONTHLY', true], ['Hostel Security Deposit', 'ONE_TIME', true]] as const)
    db.feeHeads.push({ id: uid('fh'), iid: id, name, frequency, active: true, system });
  return id;
}
route('GET', '/public/statements/:token', null, ({ params }) => {
  const [sid] = atob(params.token).split('|');
  const s = db.students.find((x) => x.id === sid);
  if (!s) throw notFound('Statement');
  const inst = db.institutions.find((i) => i.id === s.iid)!;
  const charges = db.charges.filter((c) => c.studentId === s.id && c.status !== 'CANCELLED').sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((c) => ({ description: c.description, dueDate: c.dueDate, amount: c.amount, discount: c.discountAmount, paid: c.paidAmount, balance: dueOf(c) }));
  const t = charges.reduce((a, c) => ({ charged: a.charged + c.amount, discount: a.discount + c.discount, paid: a.paid + c.paid, due: a.due + c.balance }), { charged: 0, discount: 0, paid: 0, due: 0 });
  return { institution: { slug: inst.slug, name: inst.name, branding: inst.branding, address: `${inst.address ?? ''}, ${inst.city ?? ''}`, phone: inst.phone }, student: { name: studentName(s), admissionNo: s.admissionNo, className: className(s.classId) }, generatedAt: now(), charges, totals: t };
});

// ------------------------------------------------------------------ institution
const instOf = (c: Ctx) => db.institutions.find((i) => i.id === c.iid)!;
route('GET', '/institution/profile', undefined, (c) => instView(instOf(c)));
route('PUT', '/institution/profile', P.INSTITUTION_MANAGE, (c) => { const i = instOf(c); const { name, type, email, phone, address, city, state, pincode } = c.body; Object.assign(i, { name, type, email, phone, address, city, state, pincode }); audit(c, 'UPDATE', 'Institution', i.id, 'Profile updated'); return instView(i); });
route('PUT', '/institution/branding', P.BRANDING_MANAGE, (c) => {
  const i = instOf(c); const b = c.body;
  if (!/^#[0-9a-fA-F]{6}$/.test(b.primaryColor) || !/^#[0-9a-fA-F]{6}$/.test(b.secondaryColor)) throw bad('Colours must be #RRGGBB');
  i.branding = { primaryColor: b.primaryColor, secondaryColor: b.secondaryColor, tagline: b.tagline, logoUrl: b.logoUrl, bannerUrl: b.bannerUrl, receiptFooter: b.receiptFooter };
  audit(c, 'UPDATE', 'Branding', i.id, 'Branding updated'); return instView(i);
});
route('POST', '/institution/branding/:kind', P.BRANDING_MANAGE, async (c) => ({ url: await fileToDataUrl(c.body) }));
route('PUT', '/institution/settings', P.INSTITUTION_MANAGE, (c) => { const i = instOf(c); const { hostelEnabled: _h, ...rest } = c.body; void _h; if (rest.defaultShift) rest.defaultShift = cleanShift(rest.defaultShift); if (rest.attendanceRetentionMonths !== undefined && ![6, 12, 24, 36].includes(Number(rest.attendanceRetentionMonths))) throw bad('Retention must be 6, 12, 24 or 36 months'); i.settings = { ...i.settings, ...rest }; audit(c, 'UPDATE', 'Settings', i.id, 'Settings updated'); return instView(i); });
route('GET', '/institution/export', P.INSTITUTION_MANAGE, (c) => exportData(c.iid));
route('POST', '/institution/setup-step', P.INSTITUTION_MANAGE, (c) => { const i = instOf(c); i.setupStep = Math.max(i.setupStep, Number(c.body.step)); if (i.setupStep >= 6) i.setupCompleted = true; return instView(i); });

// ------------------------------------------------------------------ academic
route('GET', '/academic-years', undefined, (c) => tenant(db.years, c));
route('POST', '/academic-years', P.ACADEMIC_MANAGE, (c) => { const y = { ...c.body, id: uid('yr'), iid: c.iid }; if (y.isCurrent) tenant(db.years, c).forEach((x) => (x.isCurrent = false)); db.years.push(y); return y; });
route('PUT', '/academic-years/:id', P.ACADEMIC_MANAGE, (c) => { const y = find(db.years, c.params.id!, c, 'Academic year'); if (c.body.isCurrent) tenant(db.years, c).forEach((x) => (x.isCurrent = false)); Object.assign(y, c.body, { id: y.id, iid: y.iid }); return y; });
route('DELETE', '/academic-years/:id', P.ACADEMIC_MANAGE, (c) => { const y = find(db.years, c.params.id!, c, 'Academic year'); if (y.isCurrent) throw bad('Cannot delete the current academic year'); db.years = db.years.filter((x) => x !== y); return {}; });

route('GET', '/classes', undefined, (c) => tenant(db.classes, c).sort((a, b) => a.displayOrder - b.displayOrder).map((x) => ({ ...x, studentCount: db.students.filter((s) => s.classId === x.id && s.status === 'ACTIVE').length })));
route('POST', '/classes', P.ACADEMIC_MANAGE, (c) => { require(c.body.name?.trim(), 'Name is required', 'name'); if (tenant(db.classes, c).some((x) => x.name.toLowerCase() === c.body.name.trim().toLowerCase())) throw bad('A class with this name already exists', { name: 'Already exists' }); const x = { id: uid('cls'), iid: c.iid, name: c.body.name.trim(), displayOrder: Number(c.body.displayOrder ?? tenant(db.classes, c).length + 1), sections: [] }; db.classes.push(x); audit(c, 'CREATE', 'Class', x.id, `Class ${x.name} created`); return x; });
route('PUT', '/classes/:id', P.ACADEMIC_MANAGE, (c) => { const x = find(db.classes, c.params.id!, c, 'Class'); x.name = c.body.name; x.displayOrder = Number(c.body.displayOrder ?? x.displayOrder); return x; });
route('DELETE', '/classes/:id', P.ACADEMIC_MANAGE, (c) => { const x = find(db.classes, c.params.id!, c, 'Class'); if (db.students.some((s) => s.classId === x.id)) throw new HttpErr(409, 'This class has students. Move or remove them first.'); db.classes = db.classes.filter((y) => y !== x); audit(c, 'DELETE', 'Class', x.id, `Class ${x.name} deleted`); return {}; });
route('POST', '/classes/:id/sections', P.ACADEMIC_MANAGE, (c) => { const x = find(db.classes, c.params.id!, c, 'Class'); const s = { id: uid('sec'), name: String(c.body.name).trim() }; require(s.name, 'Name required'); x.sections.push(s); return s; });
route('DELETE', '/classes/:id/sections/:sid', P.ACADEMIC_MANAGE, (c) => { const x = find(db.classes, c.params.id!, c, 'Class'); if (db.students.some((s) => s.sectionId === c.params.sid)) throw new HttpErr(409, 'Section has students'); x.sections = x.sections.filter((s) => s.id !== c.params.sid); return {}; });

route('GET', '/subjects', undefined, (c) => tenant(db.subjects, c));
route('POST', '/subjects', P.ACADEMIC_MANAGE, (c) => { find(db.classes, c.body.classId, c, 'Class'); const s = { id: uid('sub'), iid: c.iid, name: c.body.name, classId: c.body.classId }; db.subjects.push(s); return s; });
route('PUT', '/subjects/:id', P.ACADEMIC_MANAGE, (c) => { const s = find(db.subjects, c.params.id!, c, 'Subject'); s.name = c.body.name; s.classId = c.body.classId; return s; });
route('DELETE', '/subjects/:id', P.ACADEMIC_MANAGE, (c) => { find(db.subjects, c.params.id!, c, 'Subject'); db.subjects = db.subjects.filter((s) => s.id !== c.params.id); return {}; });

// ------------------------------------------------------------------ students
function validateStudent(b: any) {
  const e: Record<string, string> = {};
  if (!b.firstName?.trim()) e.firstName = 'First name is required';
  if (!b.classId) e.classId = 'Class is required';
  if (b.phone && !/^[6-9]\d{9}$/.test(b.phone)) e.phone = 'Enter a valid 10-digit mobile number';
  if (Object.keys(e).length) throw bad('Please fix the highlighted fields', e);
}
route('GET', '/students', P.STUDENT_VIEW, (c) => {
  const q = String(c.query.q ?? '').toLowerCase();
  let list = tenant(db.students, c);
  if (c.user!.roles.length === 1 && c.user!.roles[0] === 'TEACHER') {
    const t = tenant(db.staff, c).find((x) => x.email.toLowerCase() === c.user!.email.toLowerCase());
    if (t?.assignments.length) list = list.filter((s) => t.assignments.some((a) => a.classId === s.classId));
  }
  if (c.query.classId) list = list.filter((s) => s.classId === c.query.classId);
  if (c.query.status) list = list.filter((s) => s.status === c.query.status);
  if (q) list = list.filter((s) => `${s.firstName} ${s.lastName} ${s.admissionNo} ${s.phone ?? ''} ${s.guardians.map((g) => g.phone).join(' ')}`.toLowerCase().includes(q));
  let out = list.map(enrichStudent);
  if (String(c.query.feeDue) === 'true') out = out.filter((s) => (s.totalDue ?? 0) > 0);
  out.sort((a, b) => a.firstName.localeCompare(b.firstName));
  return page(out, c.query);
});
route('GET', '/students/:id', P.STUDENT_VIEW, (c) => enrichStudent(find(db.students, c.params.id!, c, 'Student')));
route('POST', '/students', P.STUDENT_EDIT, (c) => {
  validateStudent(c.body);
  const cls = find(db.classes, c.body.classId, c, 'Class');
  const inst = instOf(c); const yr = tenant(db.years, c).find((y) => y.isCurrent);
  const n = nextSeq(db, `adm_${c.iid}`);
  const s = { ...c.body, id: uid('stu'), iid: c.iid, admissionNo: `${inst.settings.receiptPrefix}${(yr?.startDate ?? '2026').slice(2, 4)}${String(n).padStart(4, '0')}`, guardians: (c.body.guardians ?? []).map((g: any) => ({ ...g, id: uid('g') })) };
  db.students.push(s);
  // Auto-assign the class fee structure: one-time + yearly + current month recurring.
  const st = tenant(db.structures, c).find((x) => x.classId === cls.id);
  st?.items.forEach((it) => {
    if (it.frequency === 'AD_HOC') return;
    const head = db.feeHeads.find((h) => h.id === it.feeHeadId)!;
    const d = new Date(); const period = it.frequency === 'MONTHLY' ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : it.frequency === 'ONE_TIME' ? null : yr?.name ?? null;
    db.charges.push({ id: uid('chg'), iid: c.iid, studentId: s.id, studentName: studentName(s), feeHeadId: head.id, feeHeadName: head.name, periodLabel: period, description: `${head.name}${period ? ' - ' + period : ''}`, amount: it.amount, discountAmount: 0, paidAmount: 0, dueDate: toISODate(new Date(d.getFullYear(), d.getMonth(), it.dueDay)), source: 'STRUCTURE', status: 'OPEN', createdAt: now(), createdBy: c.user!.name });
  });
  audit(c, 'CREATE', 'Student', s.id, `Student ${studentName(s)} (${s.admissionNo}) added to ${cls.name}`);
  return enrichStudent(s);
});
route('PUT', '/students/:id', P.STUDENT_EDIT, (c) => {
  validateStudent(c.body);
  const s = find(db.students, c.params.id!, c, 'Student');
  find(db.classes, c.body.classId, c, 'Class');
  const { id: _i, iid: _t, admissionNo: _a, ...rest } = c.body; void _i; void _t; void _a;
  Object.assign(s, rest, { guardians: (c.body.guardians ?? []).map((g: any) => ({ ...g, id: g.id ?? uid('g') })) });
  if (s.status === 'LEFT') db.allocations.filter((a) => a.studentId === s.id && a.status === 'ACTIVE').forEach((a) => { a.status = 'ENDED'; a.actualEndDate = today(); });
  audit(c, 'UPDATE', 'Student', s.id, `Student ${studentName(s)} updated`);
  return enrichStudent(s);
});
route('DELETE', '/students/:id', P.STUDENT_DELETE, (c) => {
  const s = find(db.students, c.params.id!, c, 'Student');
  if (db.payments.some((p) => p.studentId === s.id) || db.allocations.some((a) => a.studentId === s.id && a.status === 'ACTIVE'))
    throw new HttpErr(409, 'This student has payments or an active hostel bed. Mark the student as LEFT instead of deleting.');
  db.students = db.students.filter((x) => x !== s); db.charges = db.charges.filter((x) => x.studentId !== s.id);
  audit(c, 'DELETE', 'Student', s.id, `Student ${studentName(s)} deleted`); return {};
});
route('GET', '/students/:id/ledger', P.STUDENT_VIEW, (c) => { find(db.students, c.params.id!, c, 'Student'); return ledger(c.params.id!); });
route('POST', '/students/:id/photo', P.STUDENT_EDIT, async (c) => { const s = find(db.students, c.params.id!, c, 'Student'); s.photoUrl = await fileToDataUrl(c.body); return { url: s.photoUrl }; });
route('POST', '/students/:id/statement/send', P.STUDENT_VIEW, (c) => {
  const s = find(db.students, c.params.id!, c, 'Student');
  const token = btoa(`${s.id}|${Date.now()}`);
  audit(c, 'SEND', 'Statement', s.id, `Fee statement ${c.body.channel === 'EMAIL' ? 'emailed' : 'link created'} for ${studentName(s)}`);
  return { link: `${location.origin}/statement/${token}`, message: c.body.channel === 'EMAIL' ? `Statement emailed to ${s.guardians.find((g) => g.isPrimary)?.email || s.email || 'guardian'}` : 'Secure link created (valid 7 days)' };
});
route('POST', '/students/import', P.STUDENT_EDIT, (c) => {
  const rows: Record<string, string>[] = c.body.rows ?? [];
  if (rows.length > 1000) throw bad('Maximum 1000 rows per import');
  const errors: { row: number; message: string }[] = []; let created = 0;
  rows.forEach((r, i) => {
    const cls = tenant(db.classes, c).find((x) => x.name.toLowerCase() === String(r.class ?? '').trim().toLowerCase());
    if (!r.firstName?.trim()) return errors.push({ row: i + 2, message: 'firstName is required' });
    if (!cls) return errors.push({ row: i + 2, message: `Class "${r.class}" not found` });
    if (r.phone && !/^[6-9]\d{9}$/.test(r.phone)) return errors.push({ row: i + 2, message: 'Invalid phone' });
    const n = nextSeq(db, `adm_${c.iid}`);
    db.students.push({ id: uid('stu'), iid: c.iid, admissionNo: `${instOf(c).settings.receiptPrefix}I${String(n).padStart(4, '0')}`, firstName: r.firstName.trim(), lastName: (r.lastName ?? '').trim(), gender: (['MALE', 'FEMALE', 'OTHER'].includes(r.gender?.toUpperCase()) ? r.gender.toUpperCase() : 'OTHER') as any, phone: r.phone, email: r.email, joinDate: r.joinDate || today(), status: 'ACTIVE', classId: cls.id, sectionId: null, guardians: r.guardianName ? [{ id: uid('g'), relation: 'Guardian', name: r.guardianName, phone: r.guardianPhone ?? '', isPrimary: true }] : [] });
    created++;
  });
  audit(c, 'IMPORT', 'Student', '-', `${created} students imported`);
  return { created, errors };
});

// ------------------------------------------------------------------ staff
const staffView = (t: any) => ({ ...t, iid: undefined, shift: t.shift ?? db.institutions.find((i) => i.id === t.iid)?.settings.defaultShift, assignments: t.assignments.map((a: any) => ({ ...a, className: className(a.classId), subjectName: db.subjects.find((s) => s.id === a.subjectId)?.name })), loginRoles: db.users.find((u) => u.iid === t.iid && u.email.toLowerCase() === t.email.toLowerCase())?.roles });
function validateStaff(b: any) {
  const e: Record<string, string> = {};
  if (!b.name?.trim()) e.name = 'Name is required';
  if (!/^\S+@\S+\.\S+$/.test(b.email ?? '')) e.email = 'Valid email is required';
  if (b.phone && !/^[6-9]\d{9}$/.test(b.phone)) e.phone = '10-digit mobile number';
  if (!(Number(b.salary?.basic) >= 0)) e.basic = 'Basic salary must be 0 or more';
  if (Object.keys(e).length) throw bad('Please fix the highlighted fields', e);
}
function cleanShift(sh: any) {
  if (!sh) return null;
  const T = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!T.test(sh.start ?? '') || !T.test(sh.end ?? '')) throw bad('Shift times must be HH:mm', { shift: 'Invalid time' });
  if (sh.end <= sh.start) throw bad('Shift end must be after start', { shift: 'End before start' });
  const g = Number(sh.graceMinutes ?? 0); if (!(g >= 0 && g <= 120)) throw bad('Grace minutes must be 0-120');
  return { start: sh.start, end: sh.end, graceMinutes: g };
}
const cleanSalary = (s: any) => ({ basic: r2(Number(s?.basic ?? 0)), allowances: (s?.allowances ?? []).filter((x: any) => x.name?.trim()).map((x: any) => ({ name: String(x.name).trim().slice(0, 40), amount: r2(Number(x.amount) || 0) })), deductions: (s?.deductions ?? []).filter((x: any) => x.name?.trim()).map((x: any) => ({ name: String(x.name).trim().slice(0, 40), amount: r2(Number(x.amount) || 0) })) });
route('GET', '/staff', P.STAFF_VIEW, (c) => tenant(db.staff, c).filter((s) => !c.query.status || s.status === c.query.status).sort((a, b) => a.employeeCode.localeCompare(b.employeeCode)).map(staffView));
route('GET', '/staff/:id', P.STAFF_VIEW, (c) => staffView(find(db.staff, c.params.id!, c, 'Staff')));
route('POST', '/staff', P.STAFF_MANAGE, (c) => {
  validateStaff(c.body);
  const inst = instOf(c);
  if (inst.subscription.maxStaff && tenant(db.staff, c).filter((s) => s.status === 'ACTIVE').length >= inst.subscription.maxStaff) throw new HttpErr(409, `Your plan allows ${inst.subscription.maxStaff} staff. Contact ${db.platform.companyName} to upgrade.`);
  if (tenant(db.staff, c).some((s) => s.email.toLowerCase() === c.body.email.toLowerCase())) throw bad('A staff member with this email already exists', { email: 'Already exists' });
  const n = nextSeq(db, `emp_${c.iid}`);
  const t = { ...c.body, shift: cleanShift(c.body.shift), id: uid('stf'), iid: c.iid, employeeCode: c.body.employeeCode?.trim() || `EMP${String(n).padStart(3, '0')}`, status: c.body.status ?? 'ACTIVE', loginStatus: 'NONE', assignments: [], salary: cleanSalary(c.body.salary), leaveBalance: c.body.leaveBalance ?? { CASUAL: 8, SICK: 6, EARNED: 0, UNPAID: 0 } };
  db.staff.push(t); audit(c, 'CREATE', 'Staff', t.id, `Staff ${t.name} (${t.designation}) added`); return staffView(t);
});
route('PUT', '/staff/:id', P.STAFF_MANAGE, (c) => {
  validateStaff(c.body);
  const t = find(db.staff, c.params.id!, c, 'Staff');
  const before = JSON.stringify(t.salary);
  const { name, phone, email, gender, staffType, designation, qualification, joiningDate, address, emergencyContact, status, leaveBalance } = c.body;
  const beforeShift = JSON.stringify(t.shift ?? null);
  Object.assign(t, { name, phone, email, gender, staffType, designation, qualification, joiningDate, address, emergencyContact, status, leaveBalance: leaveBalance ?? t.leaveBalance, salary: cleanSalary(c.body.salary), shift: c.body.shift === undefined ? t.shift : cleanShift(c.body.shift) });
  if (beforeShift !== JSON.stringify(t.shift ?? null)) audit(c, 'UPDATE', 'Staff', t.id, `Shift timing of ${t.name} set to ${t.shift ? `${t.shift.start}-${t.shift.end} (+${t.shift.graceMinutes} min grace)` : 'institution default'}`);
  if (status !== 'ACTIVE') db.users.filter((u) => u.iid === c.iid && u.email.toLowerCase() === t.email.toLowerCase()).forEach((u) => (u.status = 'DISABLED'));
  audit(c, 'UPDATE', 'Staff', t.id, `Staff ${t.name} updated${before !== JSON.stringify(t.salary) ? ' (salary changed)' : ''}`); return staffView(t);
});
route('DELETE', '/staff/:id', P.STAFF_MANAGE, (c) => {
  const t = find(db.staff, c.params.id!, c, 'Staff');
  if (db.payslips.some((p) => p.staffId === t.id) || db.staffAttendance.some((a) => a.staffId === t.id)) throw new HttpErr(409, 'This staff member has attendance or salary history. Mark them as Resigned instead, so history is kept.');
  db.staff = db.staff.filter((x) => x !== t); audit(c, 'DELETE', 'Staff', t.id, `Staff ${t.name} deleted`); return {};
});
route('POST', '/staff/:id/invite', P.STAFF_MANAGE, (c) => {
  const t = find(db.staff, c.params.id!, c, 'Staff');
  const roles = ((c.body.roles as Role[]) ?? ['STAFF']).filter((r) => !r.startsWith('SUPER') && !r.startsWith('COMPANY'));
  let u = db.users.find((x) => x.email === t.email.toLowerCase() && x.iid === c.iid);
  if (!u) { u = { id: uid('u'), iid: c.iid, name: t.name, email: t.email.toLowerCase(), roles, permissions: [], status: 'INVITED', password: crypto.randomUUID(), failed: 0, phone: t.phone }; db.users.push(u); } else u.roles = roles;
  const token = crypto.randomUUID(); db.resetTokens[token] = u.id; t.loginStatus = u.status === 'ACTIVE' ? 'ACTIVE' : 'INVITED';
  const link = `${location.origin}/accept-invite?token=${token}`;
  audit(c, 'INVITE', 'Staff', t.id, `Login invite sent to ${t.email} as ${roles.join(', ')}`);
  return { message: `Invitation sent to ${t.email}`, link };
});
route('POST', '/staff/:id/assignments', P.STAFF_MANAGE, (c) => { const t = find(db.staff, c.params.id!, c, 'Staff'); find(db.classes, c.body.classId, c, 'Class'); t.assignments.push({ id: uid('ta'), classId: c.body.classId, sectionId: c.body.sectionId || null, subjectId: c.body.subjectId || null }); return staffView(t); });
route('DELETE', '/staff/:id/assignments/:aid', P.STAFF_MANAGE, (c) => { const t = find(db.staff, c.params.id!, c, 'Staff'); t.assignments = t.assignments.filter((a) => a.id !== c.params.aid); return {}; });

// ------------------------------------------------------------------ staff attendance & leave
const STAFF_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'HALF_DAY', 'LEAVE', 'HOLIDAY'];
route('GET', '/staff-attendance', P.STAFF_ATTENDANCE, (c) => {
  const date = String(c.query.date ?? today());
  return tenant(db.staff, c).filter((s) => s.status === 'ACTIVE').map((s) => {
    const r = db.staffAttendance.find((a) => a.iid === c.iid && a.staffId === s.id && a.date === date);
    const sh = s.shift ?? instOf(c).settings.defaultShift;
    const hol = holidayOn(c.iid, date);
    const wm = mins(r?.checkOut) !== null && mins(r?.checkIn) !== null ? mins(r!.checkOut)! - mins(r!.checkIn)! : undefined;
    return { staffId: s.id, staffName: s.name, designation: s.designation, status: r?.status ?? (hol ? 'HOLIDAY' : null), checkIn: r?.checkIn, checkOut: r?.checkOut, note: r?.note ?? (hol && !r ? hol.name : undefined), source: r?.source ?? (hol ? 'HOLIDAY' : undefined), shift: sh, lateMinutes: lateBy(sh, r?.checkIn), workedMinutes: wm };
  });
});
route('PUT', '/staff-attendance', P.STAFF_ATTENDANCE, (c) => {
  const date = String(c.body.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('Date is required');
  const future = date > today();
  const cut = new Date(); cut.setMonth(cut.getMonth() - (instOf(c).settings.attendanceRetentionMonths ?? 6));
  if (date < toISODate(cut)) throw bad('This date is older than the attendance retention period');
  let n = 0;
  for (const row of c.body.rows ?? []) {
    const st = find(db.staff, row.staffId, c, 'Staff');
    const idx = db.staffAttendance.findIndex((a) => a.iid === c.iid && a.staffId === row.staffId && a.date === date);
    if (!row.status) { if (idx >= 0) db.staffAttendance.splice(idx, 1); continue; }
    if (!STAFF_STATUSES.includes(row.status)) throw bad('Invalid status');
    // Future dates can only be planned as leave or holiday; presence is recorded on the day.
    if (future && !['LEAVE', 'HOLIDAY'].includes(row.status)) throw bad(`Future dates can only be marked as Leave or Holiday (${st.name})`);
    if ((row.checkIn && mins(row.checkIn) === null) || (row.checkOut && mins(row.checkOut) === null)) throw bad(`Invalid time for ${st.name} (use HH:mm)`);
    if (row.checkIn && row.checkOut && mins(row.checkOut)! <= mins(row.checkIn)!) throw bad(`Check-out must be after check-in for ${st.name}`);
    const rec = { status: row.status, note: row.note, source: 'ADMIN' as const, checkIn: ['PRESENT', 'LATE', 'HALF_DAY'].includes(row.status) ? row.checkIn || null : null, checkOut: ['PRESENT', 'LATE', 'HALF_DAY'].includes(row.status) ? row.checkOut || null : null, markedBy: c.user!.name, markedAt: now() };
    if (idx >= 0) Object.assign(db.staffAttendance[idx]!, rec);
    else db.staffAttendance.push({ iid: c.iid, staffId: row.staffId, date, ...rec });
    n++;
  }
  audit(c, 'UPDATE', 'StaffAttendance', date, `Staff attendance saved for ${date} (${n} staff)`); return { saved: n };
});
function staffMonth(iid: string, staffId: string, month: string) {
  const s = db.staff.find((x) => x.id === staffId)!;
  const inst = db.institutions.find((i) => i.id === iid)!;
  const days: Record<string, any> = {}; const sum = { present: 0, late: 0, absent: 0, halfDay: 0, leave: 0, holiday: 0, unmarked: 0 };
  for (const d of monthDates(month)) {
    const r = db.staffAttendance.find((a) => a.iid === iid && a.staffId === staffId && a.date === d);
    const hol = holidayOn(iid, d);
    if (d > today()) { days[d] = r?.status ?? (hol ? 'HOLIDAY' : null); continue; }
    if (!isWorkingDay(d, inst.settings.weeklyOff) || hol) { days[d] = r?.status ?? 'HOLIDAY'; if (hol && !r) sum.holiday++; continue; }
    days[d] = r?.status ?? null;
    if (!r) sum.unmarked++; else if (r.status === 'PRESENT') sum.present++; else if (r.status === 'LATE') sum.late++; else if (r.status === 'ABSENT') sum.absent++; else if (r.status === 'HALF_DAY') sum.halfDay++; else if (r.status === 'LEAVE') sum.leave++; else sum.holiday++;
  }
  return { staffId, staffName: s.name, designation: s.designation, ...sum, days };
}
route('GET', '/staff-attendance/summary', P.STAFF_ATTENDANCE, (c) => tenant(db.staff, c).filter((s) => s.status === 'ACTIVE').map((s) => staffMonth(c.iid, s.id, String(c.query.month))));
route('GET', '/leaves', P.LEAVE_APPROVE, (c) => tenant(db.leaves, c).filter((l) => !c.query.status || l.status === c.query.status).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)));
route('POST', '/leaves/:id/decision', P.LEAVE_APPROVE, (c) => {
  const l = find(db.leaves, c.params.id!, c, 'Leave request');
  if (l.status !== 'PENDING') throw new HttpErr(409, 'This request was already decided');
  if (!['APPROVED', 'REJECTED'].includes(c.body.status)) throw bad('Invalid decision');
  l.status = c.body.status; l.decidedBy = c.user!.name; l.decidedAt = now(); l.decisionNote = c.body.note;
  if (l.status === 'APPROVED') {
    const s = db.staff.find((x) => x.id === l.staffId)!; const inst = instOf(c);
    for (let d = pd(l.fromDate); toISODate(d) <= l.toDate; d.setDate(d.getDate() + 1)) {
      const date = toISODate(d); if (!isWorkingDay(date, inst.settings.weeklyOff)) continue;
      const status = l.type === 'UNPAID' ? 'ABSENT' : 'LEAVE';
      const idx = db.staffAttendance.findIndex((a) => a.iid === c.iid && a.staffId === l.staffId && a.date === date);
      if (idx >= 0) db.staffAttendance.splice(idx, 1);
      db.staffAttendance.push({ iid: c.iid, staffId: l.staffId, date, status, source: 'LEAVE', note: `${l.type} leave` });
    }
    if (s.leaveBalance && l.type !== 'UNPAID') s.leaveBalance[l.type] = Math.max(0, (s.leaveBalance[l.type] ?? 0) - l.days);
  }
  audit(c, l.status === 'APPROVED' ? 'APPROVE' : 'REJECT', 'Leave', l.id, `${l.type} leave of ${l.staffName} (${l.fromDate} to ${l.toDate}) ${l.status.toLowerCase()}`); return l;
});

// ------------------------------------------------------------------ payroll
function payrollSummary(c: Ctx, month: string) {
  const slips = tenant(db.payslips, c).filter((p) => p.month === month).sort((a, b) => a.employeeCode.localeCompare(b.employeeCode)).map(({ iid: _i, ...p }) => { void _i; return p; });
  const t = slips.reduce((a, p) => ({ gross: a.gross + p.gross + p.bonus, deductions: a.deductions + p.totalDeductions, net: a.net + p.net, paid: a.paid + (p.status === 'PAID' ? p.net : 0), pending: a.pending + (p.status !== 'PAID' ? p.net : 0) }), { gross: 0, deductions: 0, net: 0, paid: 0, pending: 0 });
  return { month, payslips: slips, totals: { gross: r2(t.gross), deductions: r2(t.deductions), net: r2(t.net), paid: r2(t.paid), pending: r2(t.pending) } };
}
const recalc = (p: any) => { const ded = p.deductions.reduce((s: number, d: any) => s + d.amount, 0); p.totalDeductions = r2(p.lopAmount + ded + p.advanceDeduction); p.net = r2(p.gross + p.bonus - p.totalDeductions); };
route('GET', '/payroll', P.PAYROLL_VIEW, (c) => payrollSummary(c, String(c.query.month)));
route('POST', '/payroll/generate', P.PAYROLL_MANAGE, (c) => {
  const month = String(c.body.month);
  if (!/^\d{4}-\d{2}$/.test(month) || month > today().slice(0, 7)) throw bad('Payroll can only be generated for the current or a past month');
  let n = 0;
  for (const s of tenant(db.staff, c).filter((x) => x.status === 'ACTIVE')) {
    const existing = db.payslips.find((p) => p.iid === c.iid && p.staffId === s.id && p.month === month);
    if (existing && existing.status !== 'DRAFT') continue; // never touch finalised/paid payslips
    const base = computePayslip(db, c.iid, s, month);
    if (existing) { const { bonus, advanceDeduction, remarks } = existing; Object.assign(existing, base, { bonus, advanceDeduction, remarks }); recalc(existing); }
    else db.payslips.push({ ...base, id: uid('psl'), iid: c.iid, status: 'DRAFT' });
    n++;
  }
  audit(c, 'GENERATE', 'Payroll', month, `Payroll generated for ${month} (${n} staff)`); return payrollSummary(c, month);
});
route('PATCH', '/payroll/payslips/:id', P.PAYROLL_MANAGE, (c) => {
  const p = find(db.payslips, c.params.id!, c, 'Payslip');
  if (p.status !== 'DRAFT') throw new HttpErr(409, 'Only draft payslips can be adjusted');
  const bonus = r2(Number(c.body.bonus) || 0); const adv = r2(Number(c.body.advanceDeduction) || 0);
  if (bonus < 0 || adv < 0) throw bad('Amounts cannot be negative');
  p.bonus = bonus; p.advanceDeduction = adv; p.remarks = c.body.remarks; recalc(p);
  if (p.net < 0) throw bad('Net salary cannot be negative');
  audit(c, 'UPDATE', 'Payslip', p.id, `Payslip ${p.month} of ${p.staffName} adjusted (bonus ${bonus}, advance ${adv})`); return p;
});
route('POST', '/payroll/finalize', P.PAYROLL_MANAGE, (c) => { let n = 0; tenant(db.payslips, c).filter((p) => p.month === c.body.month && p.status === 'DRAFT').forEach((p) => { p.status = 'FINALIZED'; n++; }); audit(c, 'FINALIZE', 'Payroll', c.body.month, `Payroll ${c.body.month} finalised (${n} payslips)`); return payrollSummary(c, c.body.month); });
route('POST', '/payroll/mark-paid', P.PAYROLL_MANAGE, (c) => {
  const { ids, paidOn, mode, reference } = c.body;
  if (!paidOn || paidOn > today()) throw bad('Payment date cannot be in the future');
  let n = 0;
  for (const id of ids as string[]) {
    const p = find(db.payslips, id, c, 'Payslip');
    if (p.status !== 'FINALIZED') continue;
    Object.assign(p, { status: 'PAID', paidOn, paymentMode: mode, paymentReference: reference?.trim() || null, paidBy: c.user!.name }); n++;
    if (instOf(c).subscription.modules.includes('EXPENSES')) db.expenses.push({ id: uid('exp'), iid: c.iid, date: paidOn, category: 'Salary', description: `Salary ${p.month} - ${p.staffName}`, amount: p.net, paidTo: p.staffName, mode, reference: reference || undefined, createdBy: c.user!.name, source: 'PAYROLL' });
  }
  audit(c, 'PAY', 'Payroll', '-', `${n} salaries marked as paid`); return { updated: n };
});
route('GET', '/payroll/payslips/:id', P.SELF_SERVICE, (c) => {
  const p = find(db.payslips, c.params.id!, c, 'Payslip');
  const me = publicUser(c.user!);
  if (!me.permissions.includes(P.PAYROLL_VIEW) && p.staffId !== me.staffId) throw new HttpErr(403, 'You can only view your own payslips');
  const { iid: _i, ...rest } = p; void _i; return rest;
});
route('GET', '/staff/:id/payslips', P.PAYROLL_VIEW, (c) => { find(db.staff, c.params.id!, c, 'Staff'); return tenant(db.payslips, c).filter((p) => p.staffId === c.params.id).sort((a, b) => b.month.localeCompare(a.month)); });

// ------------------------------------------------------------------ employee self-service
function myStaff(c: Ctx) {
  const s = tenant(db.staff, c).find((x) => x.email.toLowerCase() === c.user!.email.toLowerCase());
  if (!s) throw new HttpErr(404, 'No staff record is linked to your login. Ask your administrator.');
  return s;
}
route('GET', '/me/workspace', P.SELF_SERVICE, (c) => {
  const s = tenant(db.staff, c).find((x) => x.email.toLowerCase() === c.user!.email.toLowerCase());
  const month = String(c.query.month ?? today().slice(0, 7));
  const inst = instOf(c);
  if (!s) return { staff: null, today: { status: null, canSelfMark: false }, month: null, leaves: [], payslips: [], sessions: [], requests: [] };
  const t = db.staffAttendance.find((a) => a.iid === c.iid && a.staffId === s.id && a.date === today());
  const hol = holidayOn(c.iid, today());
  const to7 = toISODate(new Date(Date.now() + 7 * 86_400_000));
  return {
    staff: staffView(s), today: { status: t?.status ?? (hol ? 'HOLIDAY' : null), checkIn: t?.checkIn, checkOut: t?.checkOut, lateMinutes: lateBy(shiftOf(c, s), t?.checkIn), holiday: hol?.name ?? null, canSelfMark: inst.settings.staffSelfAttendance && isWorkingDay(today(), inst.settings.weeklyOff) && !hol },
    sessions: inst.subscription.modules.includes('STUDENTS') ? sessionsFor(c.iid, today(), to7, { staffId: s.id }) : [],
    requests: tenant(db.attendanceRequests, c).filter((r) => r.staffId === s.id).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)).slice(0, 10),
    month: staffMonth(c.iid, s.id, month), leaves: tenant(db.leaves, c).filter((l) => l.staffId === s.id).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)),
    payslips: inst.subscription.modules.includes('PAYROLL') ? tenant(db.payslips, c).filter((p) => p.staffId === s.id && p.status !== 'DRAFT').sort((a, b) => b.month.localeCompare(a.month)) : [],
  };
});
const hhmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
route('POST', '/me/attendance/check-in', P.SELF_SERVICE, (c) => {
  const s = myStaff(c); const inst = instOf(c);
  if (!inst.settings.staffSelfAttendance) throw new HttpErr(403, 'Self check-in is turned off by your institution');
  const ex = db.staffAttendance.find((a) => a.iid === c.iid && a.staffId === s.id && a.date === today());
  if (ex?.checkIn) throw new HttpErr(409, `Already checked in at ${ex.checkIn}`);
  if (ex?.status === 'LEAVE') throw new HttpErr(409, 'You are on approved leave today');
  const t = hhmm(); const late = lateBy(shiftOf(c, s), t); const status = late > 0 ? 'LATE' as const : 'PRESENT' as const;
  if (ex) Object.assign(ex, { status, checkIn: t, source: 'SELF' });
  else db.staffAttendance.push({ iid: c.iid, staffId: s.id, date: today(), status, checkIn: t, checkOut: null, source: 'SELF' });
  audit(c, 'CHECK_IN', 'StaffAttendance', s.id, `${s.name} checked in at ${t}${late ? ` (${late} min late)` : ''}`); return { ok: true, status, lateMinutes: late };
});
route('POST', '/me/attendance/check-out', P.SELF_SERVICE, (c) => {
  const s = myStaff(c);
  const ex = db.staffAttendance.find((a) => a.iid === c.iid && a.staffId === s.id && a.date === today());
  if (!ex?.checkIn) throw new HttpErr(409, 'Check in first');
  if (ex.checkOut) throw new HttpErr(409, `Already checked out at ${ex.checkOut}`);
  ex.checkOut = hhmm();
  const sh = shiftOf(c, s); const worked = mins(ex.checkOut)! - mins(ex.checkIn)!; const shiftLen = mins(sh.end)! - mins(sh.start)!;
  if (worked < shiftLen / 2) { ex.status = 'HALF_DAY'; ex.note = 'Worked less than half the shift'; }
  audit(c, 'CHECK_OUT', 'StaffAttendance', s.id, `${s.name} checked out at ${ex.checkOut} (${Math.floor(worked / 60)}h ${worked % 60}m)`); return { ok: true, status: ex.status };
});
route('POST', '/me/leaves', P.SELF_SERVICE, (c) => {
  const s = myStaff(c); const b = c.body; const inst = instOf(c);
  if (!['CASUAL', 'SICK', 'EARNED', 'UNPAID'].includes(b.type)) throw bad('Choose a leave type');
  if (!b.fromDate || !b.toDate || b.toDate < b.fromDate) throw bad('Check the dates', { toDate: 'Must be on or after the start date' });
  if (!b.reason?.trim() || b.reason.length > 300) throw bad('Reason is required (max 300 characters)', { reason: 'Required' });
  let days = 0; for (let d = pd(b.fromDate); toISODate(d) <= b.toDate; d.setDate(d.getDate() + 1)) if (isWorkingDay(toISODate(d), inst.settings.weeklyOff)) days++;
  if (days === 0) throw bad('Selected dates are all holidays');
  if (b.type !== 'UNPAID' && (s.leaveBalance?.[b.type as 'CASUAL'] ?? 0) < days) throw bad(`Not enough ${b.type.toLowerCase()} leave balance. Choose Unpaid leave.`);
  if (tenant(db.leaves, c).some((l) => l.staffId === s.id && ['PENDING', 'APPROVED'].includes(l.status) && !(l.toDate < b.fromDate || l.fromDate > b.toDate))) throw bad('You already have leave on these dates');
  const l = { id: uid('lv'), iid: c.iid, staffId: s.id, staffName: s.name, type: b.type, fromDate: b.fromDate, toDate: b.toDate, days, reason: b.reason.trim(), status: 'PENDING' as const, appliedAt: now() };
  db.leaves.push(l); audit(c, 'APPLY', 'Leave', l.id, `${s.name} applied for ${days} day(s) ${b.type.toLowerCase()} leave`); return l;
});
route('POST', '/me/leaves/:id/cancel', P.SELF_SERVICE, (c) => { const s = myStaff(c); const l = find(db.leaves, c.params.id!, c, 'Leave'); if (l.staffId !== s.id) throw new HttpErr(403, 'Not your leave request'); if (l.status !== 'PENDING') throw new HttpErr(409, 'Only pending requests can be cancelled'); l.status = 'CANCELLED'; return l; });

// ------------------------------------------------------------------ student attendance
const STUDENT_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'LEAVE'];
route('GET', '/student-attendance', P.STUDENT_ATTENDANCE, (c) => {
  find(db.classes, String(c.query.classId), c, 'Class');
  const date = String(c.query.date);
  return tenant(db.students, c).filter((s) => s.status === 'ACTIVE' && s.classId === c.query.classId && (!c.query.sectionId || s.sectionId === c.query.sectionId))
    .sort((a, b) => Number(a.rollNo ?? 999) - Number(b.rollNo ?? 999) || a.firstName.localeCompare(b.firstName))
    .map((s) => { const rec = db.studentAttendance.find((a) => a.iid === c.iid && a.studentId === s.id && a.date === date); const g = s.guardians.find((x) => x.isPrimary) ?? s.guardians[0]; return { studentId: s.id, name: studentName(s), admissionNo: s.admissionNo, rollNo: s.rollNo, gender: s.gender, photoUrl: s.photoUrl, sectionName: sectionName(s.classId, s.sectionId), guardianName: g?.name, guardianPhone: g?.phone ?? s.phone, status: rec?.status ?? null, markedBy: rec?.markedBy, markedAt: rec?.markedAt }; });
});
route('PUT', '/student-attendance', P.STUDENT_ATTENDANCE, (c) => {
  const { classId, date, rows } = c.body;
  find(db.classes, classId, c, 'Class');
  if (!date || date > today()) throw bad('Attendance cannot be marked for a future date');
  const keep = instOf(c).settings.attendanceRetentionMonths ?? 6; const cut = new Date(); cut.setMonth(cut.getMonth() - keep);
  if (date < toISODate(cut)) throw bad(`Attendance older than ${keep} months cannot be changed`);
  const hol = holidayOn(c.iid, date); if (hol) throw bad(`${date} is a holiday (${hol.name})`);
  let n = 0;
  for (const r of rows ?? []) {
    const s = find(db.students, r.studentId, c, 'Student');
    const idx = db.studentAttendance.findIndex((a) => a.iid === c.iid && a.studentId === s.id && a.date === date);
    if (!r.status) { if (idx >= 0) db.studentAttendance.splice(idx, 1); continue; }
    if (!STUDENT_STATUSES.includes(r.status)) throw bad('Invalid status');
    if (s.classId !== classId) throw bad(`${studentName(s)} is not in this class`);
    if (idx >= 0) Object.assign(db.studentAttendance[idx]!, { status: r.status, markedBy: c.user!.name, markedAt: now() }); else db.studentAttendance.push({ iid: c.iid, classId, studentId: s.id, date, status: r.status, markedBy: c.user!.name, markedAt: now() });
    n++;
  }
  audit(c, 'UPDATE', 'StudentAttendance', classId, `Attendance saved for ${className(classId)} on ${date} (${n} students)`); return { saved: n };
});

// ---- class cards + day report (one card per class / section)
const sectionName = (classId: string, sectionId?: string | null) => (sectionId ? db.classes.find((x) => x.id === classId)?.sections.find((s) => s.id === sectionId)?.name : undefined);
function attendanceGroups(iid: string) {
  const studs = db.students.filter((s) => s.iid === iid && s.status === 'ACTIVE');
  return db.classes.filter((cl) => cl.iid === iid).sort((a, b) => a.displayOrder - b.displayOrder).flatMap((cl) => {
    const inClass = studs.filter((s) => s.classId === cl.id);
    const groups = cl.sections.map((sec) => ({ classId: cl.id, className: cl.name, sectionId: sec.id as string | null, sectionName: sec.name as string | undefined, students: inClass.filter((s) => s.sectionId === sec.id) }));
    const noSec = inClass.filter((s) => !s.sectionId || !cl.sections.some((x) => x.id === s.sectionId));
    if (!cl.sections.length || noSec.length) groups.push({ classId: cl.id, className: cl.name, sectionId: null, sectionName: cl.sections.length ? 'No section' : undefined, students: cl.sections.length ? noSec : inClass });
    return groups;
  });
}
function groupDay(iid: string, ids: string[], date: string) {
  const recs = db.studentAttendance.filter((a) => a.iid === iid && a.date === date && ids.includes(a.studentId));
  const k = (st: string) => recs.filter((r) => r.status === st).length;
  const last = [...recs].sort((a, b) => (b.markedAt ?? '').localeCompare(a.markedAt ?? ''))[0];
  const present = k('PRESENT') + k('LATE');
  return { total: ids.length, marked: recs.length, present: k('PRESENT'), absent: k('ABSENT'), late: k('LATE'), leave: k('LEAVE'), percent: recs.length ? Math.round((present / recs.length) * 100) : null, markedBy: last?.markedBy, markedAt: last?.markedAt };
}
route('GET', '/student-attendance/overview', P.STUDENT_ATTENDANCE, (c) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(c.query.date)) ? String(c.query.date) : today();
  const inst = instOf(c); const hol = holidayOn(c.iid, date); const weeklyOff = (inst.settings.weeklyOff ?? [0]).includes(pd(date).getDay());
  const groups = attendanceGroups(c.iid).map((g) => ({ classId: g.classId, className: g.className, sectionId: g.sectionId, sectionName: g.sectionName, ...groupDay(c.iid, g.students.map((s) => s.id), date) }));
  const absentees = db.studentAttendance.filter((a) => a.iid === c.iid && a.date === date && (a.status === 'ABSENT' || a.status === 'LEAVE')).map((a) => {
    const s = db.students.find((x) => x.id === a.studentId); if (!s || s.status !== 'ACTIVE') return null;
    const g = s.guardians.find((x) => x.isPrimary) ?? s.guardians[0];
    return { studentId: s.id, name: studentName(s), admissionNo: s.admissionNo, className: className(s.classId), sectionName: sectionName(s.classId, s.sectionId), status: a.status, guardianName: g?.name, guardianPhone: g?.phone ?? s.phone };
  }).filter(Boolean);
  const withStudents = groups.filter((g) => g.total);
  const sum = (k: 'total' | 'marked' | 'present' | 'absent' | 'late' | 'leave') => withStudents.reduce((t, g) => t + g[k], 0);
  return { date, holiday: hol?.name ?? null, weeklyOff, groups, absentees, totals: { classes: withStudents.length, classesMarked: withStudents.filter((g) => g.marked >= g.total).length, classesPartly: withStudents.filter((g) => g.marked > 0 && g.marked < g.total).length, students: sum('total'), marked: sum('marked'), present: sum('present'), absent: sum('absent'), late: sum('late'), leave: sum('leave') } };
});
route('GET', '/student-attendance/daily-report', P.STUDENT_ATTENDANCE, (c) => {
  const cl = find(db.classes, String(c.query.classId), c, 'Class');
  const month = /^\d{4}-\d{2}$/.test(String(c.query.month)) ? String(c.query.month) : today().slice(0, 7);
  const secId = c.query.sectionId || null;
  const studs = tenant(db.students, c).filter((s) => s.status === 'ACTIVE' && s.classId === cl.id && (!secId || s.sectionId === secId));
  const ids = studs.map((s) => s.id);
  const inst = instOf(c); const first = pd(`${month}-01`); const days: unknown[] = [];
  for (let d = new Date(first); d.getMonth() === first.getMonth(); d.setDate(d.getDate() + 1)) {
    const date = toISODate(d); if (date > today()) break;
    const hol = holidayOn(c.iid, date); const off = (inst.settings.weeklyOff ?? [0]).includes(d.getDay());
    days.push({ date, holiday: hol?.name ?? null, weeklyOff: off, ...groupDay(c.iid, ids, date) });
  }
  const students = studs.map((s) => {
    const recs = db.studentAttendance.filter((a) => a.iid === c.iid && a.studentId === s.id && a.date.startsWith(month));
    const k = (st: string) => recs.filter((r) => r.status === st).length; const present = k('PRESENT') + k('LATE');
    return { studentId: s.id, name: studentName(s), admissionNo: s.admissionNo, rollNo: s.rollNo, present: k('PRESENT'), absent: k('ABSENT'), late: k('LATE'), leave: k('LEAVE'), marked: recs.length, percent: recs.length ? Math.round((present / recs.length) * 100) : 0 };
  }).sort((a, b) => a.percent - b.percent);
  return { classId: cl.id, className: cl.name, sectionName: sectionName(cl.id, secId), month, days: (days as { marked: number }[]).reverse(), students };
});
route('GET', '/student-attendance/summary', P.STUDENT_ATTENDANCE, (c) => {
  const month = String(c.query.month);
  return tenant(db.students, c).filter((s) => s.status === 'ACTIVE' && s.classId === c.query.classId).map((s) => {
    const recs = db.studentAttendance.filter((a) => a.iid === c.iid && a.studentId === s.id && a.date.startsWith(month));
    const k = (st: string) => recs.filter((r) => r.status === st).length;
    const present = k('PRESENT') + k('LATE');
    return { studentId: s.id, name: studentName(s), admissionNo: s.admissionNo, present: k('PRESENT'), absent: k('ABSENT'), late: k('LATE'), leave: k('LEAVE'), marked: recs.length, percent: recs.length ? Math.round((present / recs.length) * 100) : 0 };
  });
});
route('GET', '/students/:id/attendance', P.STUDENT_VIEW, (c) => {
  find(db.students, c.params.id!, c, 'Student');
  const recs = db.studentAttendance.filter((a) => a.iid === c.iid && a.studentId === c.params.id).sort((a, b) => b.date.localeCompare(a.date));
  const present = recs.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  return { percent: recs.length ? Math.round((present / recs.length) * 100) : 0, present, absent: recs.filter((r) => r.status === 'ABSENT').length, marked: recs.length, recent: recs.slice(0, 30).map((r) => ({ date: r.date, status: r.status })) };
});

// ------------------------------------------------------------------ expenses
const EXPENSE_CATEGORIES = ['Rent', 'Salary', 'Electricity', 'Water', 'Internet & Phone', 'Hostel Mess', 'Maintenance', 'Stationery', 'Marketing', 'Transport', 'Taxes & Fees', 'Other'];
route('GET', '/expenses/categories', P.EXPENSE_VIEW, (c) => [...new Set([...EXPENSE_CATEGORIES, ...tenant(db.expenses, c).map((e) => e.category)])]);
route('GET', '/expenses', P.EXPENSE_VIEW, (c) => {
  const q = String(c.query.q ?? '').toLowerCase();
  return tenant(db.expenses, c).filter((e) => (!c.query.from || e.date >= c.query.from) && (!c.query.to || e.date <= c.query.to) && (!c.query.category || e.category === c.query.category) && (!q || `${e.description} ${e.paidTo ?? ''} ${e.reference ?? ''}`.toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date)).map(({ iid: _i, ...e }) => { void _i; return e; });
});
function validateExpense(b: any) {
  const e: Record<string, string> = {};
  if (!(Number(b.amount) > 0)) e.amount = 'Amount must be greater than 0';
  if (!b.date || b.date > today()) e.date = 'Date cannot be in the future';
  if (!b.category?.trim()) e.category = 'Category is required';
  if (!b.description?.trim()) e.description = 'Description is required';
  if (Object.keys(e).length) throw bad('Please fix the highlighted fields', e);
}
route('POST', '/expenses', P.EXPENSE_MANAGE, (c) => { validateExpense(c.body); const e = { id: uid('exp'), iid: c.iid, date: c.body.date, category: c.body.category.trim().slice(0, 40), description: c.body.description.trim().slice(0, 200), amount: r2(Number(c.body.amount)), paidTo: c.body.paidTo?.trim(), mode: c.body.mode ?? 'CASH', reference: c.body.reference?.trim() || undefined, createdBy: c.user!.name, source: 'MANUAL' as const }; db.expenses.push(e); audit(c, 'CREATE', 'Expense', e.id, `Expense ${e.category}: ${e.description} (${e.amount})`); return e; });
route('PUT', '/expenses/:id', P.EXPENSE_MANAGE, (c) => { validateExpense(c.body); const e = find(db.expenses, c.params.id!, c, 'Expense'); if (e.source === 'PAYROLL') throw new HttpErr(409, 'Salary expenses come from payroll and cannot be edited here'); const before = `${e.amount}`; Object.assign(e, { date: c.body.date, category: c.body.category.trim(), description: c.body.description.trim(), amount: r2(Number(c.body.amount)), paidTo: c.body.paidTo?.trim(), mode: c.body.mode, reference: c.body.reference?.trim() || undefined }); audit(c, 'UPDATE', 'Expense', e.id, `Expense "${e.description}" updated (amount ${before} -> ${e.amount})`); return e; });
route('DELETE', '/expenses/:id', P.EXPENSE_MANAGE, (c) => { const e = find(db.expenses, c.params.id!, c, 'Expense'); if (e.source === 'PAYROLL') throw new HttpErr(409, 'Salary expenses come from payroll and cannot be deleted'); if (!c.body?.reason || String(c.body.reason).trim().length < 5) throw bad('Reason required'); db.expenses = db.expenses.filter((x) => x !== e); audit(c, 'DELETE', 'Expense', e.id, `Expense "${e.description}" (${e.amount}) deleted: ${c.body.reason}`); return {}; });
route('GET', '/reports/income-expense', P.EXPENSE_VIEW, (c) => {
  const out = []; const months = Math.min(24, Number(c.query.months ?? 6));
  for (let k = months - 1; k >= 0; k--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); const key = toISODate(d).slice(0, 7);
    const income = r2(tenant(db.payments, c).filter((p) => p.status === 'ACTIVE' && p.paidOn.startsWith(key)).reduce((s, p) => s + p.amount, 0));
    const expense = r2(tenant(db.expenses, c).filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.amount, 0));
    out.push({ month: d.toLocaleString('en-IN', { month: 'short', year: '2-digit' }), income, expense, profit: r2(income - expense) });
  }
  return out;
});

function extraDashboard(c: Ctx) {
  const inst = instOf(c); const mods = inst.subscription.modules; const t = today();
  const staff = tenant(db.staff, c).filter((s) => s.status === 'ACTIVE');
  const todays = db.staffAttendance.filter((a) => a.iid === c.iid && a.date === t);
  const m = t.slice(0, 7);
  const sa = db.studentAttendance.filter((a) => a.iid === c.iid && a.date === t);
  return {
    staff: mods.includes('STAFF') ? { total: staff.length, presentToday: todays.filter((a) => a.status === 'PRESENT' || a.status === 'HALF_DAY').length, onLeaveToday: todays.filter((a) => a.status === 'LEAVE').length, pendingLeaves: tenant(db.leaves, c).filter((l) => l.status === 'PENDING').length } : null,
    expenses: mods.includes('EXPENSES') ? { thisMonth: r2(tenant(db.expenses, c).filter((e) => e.date.startsWith(m)).reduce((s, e) => s + e.amount, 0)), incomeThisMonth: r2(tenant(db.payments, c).filter((p) => p.status === 'ACTIVE' && p.paidOn.startsWith(m)).reduce((s, p) => s + p.amount, 0)) } : null,
    studentAttendanceToday: mods.includes('STUDENTS') ? { marked: sa.length, present: sa.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length } : null,
    today: mods.includes('STUDENTS') ? (() => {
      const groups = attendanceGroups(c.iid).filter((g) => g.students.length).map((g) => ({ name: `${g.className}${g.sectionName ? ` ${g.sectionName}` : ''}`, ...groupDay(c.iid, g.students.map((s) => s.id), t) }));
      const hol = holidayOn(c.iid, t); const off = (inst.settings.weeklyOff ?? [0]).includes(pd(t).getDay());
      return { holiday: hol?.name ?? (off ? 'Weekly off' : null), classesTotal: groups.length, classesMarked: groups.filter((g) => g.marked >= g.total).length, notMarked: groups.filter((g) => g.marked < g.total).map((g) => g.name), studentsTotal: groups.reduce((x, g) => x + g.total, 0), marked: groups.reduce((x, g) => x + g.marked, 0), present: groups.reduce((x, g) => x + g.present + g.late, 0), absent: groups.reduce((x, g) => x + g.absent, 0) };
    })() : null,
    pending: {
      leaves: mods.includes('STAFF') ? tenant(db.leaves, c).filter((l) => l.status === 'PENDING').length : 0,
      corrections: mods.includes('STAFF') ? tenant(db.attendanceRequests, c).filter((r) => r.status === 'PENDING').length : 0,
      testsAwaitingMarks: mods.includes('STUDENTS') ? tenant(db.assessments, c).filter((a) => a.date <= t && !db.results.some((r) => r.assessmentId === a.id && (r.marks !== null || r.absent))).length : 0,
      upcomingTests: mods.includes('STUDENTS') ? tenant(db.assessments, c).filter((a) => a.date > t && daysBetween(t, a.date) <= 7).length : 0,
    },
    newStudentsThisMonth: tenant(db.students, c).filter((s) => (s.joinDate ?? '').startsWith(m)).length,
  };
}

/** Full data export for one institution (the institution owns its data). Secrets are never exported. */
function exportData(iid: string) {
  const pick = <X extends { iid: string }>(l: X[]) => l.filter((x) => x.iid === iid).map(({ iid: _i, ...r }) => { void _i; return r; });
  const inst = db.institutions.find((i) => i.id === iid)!;
  return {
    exportedAt: now(), institution: instView(inst), users: db.users.filter((u) => u.iid === iid).map((u) => ({ name: u.name, email: u.email, roles: u.roles, status: u.status })),
    academicYears: pick(db.years), classes: pick(db.classes), subjects: pick(db.subjects), students: pick(db.students), studentAttendance: pick(db.studentAttendance),
    staff: pick(db.staff), staffAttendance: pick(db.staffAttendance), leaves: pick(db.leaves), payslips: pick(db.payslips),
    feeHeads: pick(db.feeHeads), feeStructures: pick(db.structures), charges: pick(db.charges), payments: pick(db.payments),
    hostels: pick(db.hostels), rooms: pick(db.rooms), beds: pick(db.beds), hostelAllocations: pick(db.allocations), expenses: pick(db.expenses), auditLog: pick(db.audit),
    holidays: pick(db.holidays), timetable: pick(db.timetable), sessionChanges: pick(db.overrides), sessionAttendance: pick(db.sessionAttendance), sessionLogs: pick(db.sessionLogs), attendanceRequests: pick(db.attendanceRequests),
    tests: pick(db.assessments), marks: pick(db.results), ratings: pick(db.ratings),
  };
}

// ------------------------------------------------------------------ fees
route('GET', '/fee-heads', undefined, (c) => tenant(db.feeHeads, c));
route('POST', '/fee-heads', P.FEE_SETUP, (c) => { require(c.body.name?.trim(), 'Name is required', 'name'); const h = { id: uid('fh'), iid: c.iid, name: c.body.name.trim(), frequency: c.body.frequency, active: c.body.active ?? true }; db.feeHeads.push(h); audit(c, 'CREATE', 'FeeHead', h.id, `Fee head ${h.name} created`); return h; });
route('PUT', '/fee-heads/:id', P.FEE_SETUP, (c) => { const h = find(db.feeHeads, c.params.id!, c, 'Fee head'); if (h.system && c.body.frequency !== h.frequency) throw bad('System fee heads cannot change frequency'); Object.assign(h, { name: c.body.name, frequency: c.body.frequency, active: c.body.active }); return h; });
route('DELETE', '/fee-heads/:id', P.FEE_SETUP, (c) => { const h = find(db.feeHeads, c.params.id!, c, 'Fee head'); if (h.system) throw bad('System fee heads cannot be deleted'); if (db.charges.some((x) => x.feeHeadId === h.id)) throw new HttpErr(409, 'Fee head is used by existing charges. Deactivate it instead.'); db.feeHeads = db.feeHeads.filter((x) => x !== h); return {}; });

const enrichStructure = (s: any) => ({ ...s, className: className(s.classId), items: s.items.map((i: any) => ({ ...i, feeHeadName: db.feeHeads.find((h) => h.id === i.feeHeadId)?.name })) });
route('GET', '/fee-structures', undefined, (c) => tenant(db.structures, c).map(enrichStructure));
route('POST', '/fee-structures', P.FEE_SETUP, (c) => { find(db.classes, c.body.classId, c, 'Class'); const yr = tenant(db.years, c).find((y) => y.isCurrent); const s = { id: uid('fs'), iid: c.iid, name: c.body.name, classId: c.body.classId, academicYearId: c.body.academicYearId || yr?.id, items: c.body.items }; db.structures.push(s); audit(c, 'CREATE', 'FeeStructure', s.id, `Fee structure ${s.name} created`); return enrichStructure(s); });
route('PUT', '/fee-structures/:id', P.FEE_SETUP, (c) => { const s = find(db.structures, c.params.id!, c, 'Fee structure'); Object.assign(s, { name: c.body.name, classId: c.body.classId, items: c.body.items }); audit(c, 'UPDATE', 'FeeStructure', s.id, `Fee structure ${s.name} updated`); return enrichStructure(s); });
route('DELETE', '/fee-structures/:id', P.FEE_SETUP, (c) => { find(db.structures, c.params.id!, c, 'Fee structure'); db.structures = db.structures.filter((s) => s.id !== c.params.id); return {}; });

function planCharges(c: Ctx) {
  const { classId, feeHeadIds, periodLabel, dueDate } = c.body;
  require(Array.isArray(feeHeadIds) && feeHeadIds.length, 'Select at least one fee head');
  require(periodLabel, 'Period is required'); require(dueDate, 'Due date is required');
  const students = tenant(db.students, c).filter((s) => s.status === 'ACTIVE' && (classId === 'ALL' || s.classId === classId));
  const rows: any[] = [];
  for (const hid of feeHeadIds) {
    const head = find(db.feeHeads, hid, c, 'Fee head');
    for (const s of students) {
      let amount = 0; let allocationId: string | null = null; let desc = `${head.name} - ${periodLabel}`;
      if (head.system && head.name === 'Hostel Rent') {
        const a = db.allocations.find((x) => x.studentId === s.id && x.status === 'ACTIVE'); if (!a) continue;
        amount = a.monthlyRent; allocationId = a.id; desc = `Hostel rent - ${periodLabel} - Room ${a.roomNo} Bed ${a.bedLabel}`;
      } else {
        const item = tenant(db.structures, c).find((x) => x.classId === s.classId)?.items.find((i) => i.feeHeadId === hid);
        if (!item) continue; amount = item.amount;
      }
      const exists = db.charges.some((x) => x.studentId === s.id && x.feeHeadId === hid && x.periodLabel === periodLabel && x.status !== 'CANCELLED');
      rows.push({ studentId: s.id, studentName: studentName(s), admissionNo: s.admissionNo, feeHeadName: head.name, amount, alreadyExists: exists, _head: head, _desc: desc, _alloc: allocationId, _due: dueDate });
    }
  }
  return rows;
}
route('POST', '/fee-charges/generate', P.FEE_GENERATE, (c) => {
  const rows = planCharges(c);
  const fresh = rows.filter((r) => !r.alreadyExists);
  if (String(c.query.preview) === 'true') {
    return { rows: rows.map(({ _head, _desc, _alloc, _due, ...r }) => { void _head; void _desc; void _alloc; void _due; return r; }), newCount: fresh.length, skippedCount: rows.length - fresh.length, totalAmount: r2(fresh.reduce((s, r) => s + r.amount, 0)) };
  }
  fresh.forEach((r) => db.charges.push({ id: uid('chg'), iid: c.iid, studentId: r.studentId, studentName: r.studentName, feeHeadId: r._head.id, feeHeadName: r._head.name, periodLabel: c.body.periodLabel, description: r._desc, amount: r.amount, discountAmount: 0, paidAmount: 0, dueDate: r._due, source: r._alloc ? 'HOSTEL' : 'STRUCTURE', status: 'OPEN', createdAt: now(), createdBy: c.user!.name, allocationId: r._alloc }));
  audit(c, 'GENERATE', 'FeeCharge', '-', `${fresh.length} charges generated for ${c.body.periodLabel}`);
  return { created: fresh.length };
});
route('POST', '/fee-charges', P.FEE_CHARGE_CREATE, (c) => {
  const { studentIds, feeHeadId, amount, description, dueDate } = c.body;
  require(Number(amount) > 0, 'Amount must be greater than 0', 'amount'); require(description?.trim(), 'Description is required', 'description');
  const head = find(db.feeHeads, feeHeadId, c, 'Fee head');
  return (studentIds as string[]).map((sid) => {
    const s = find(db.students, sid, c, 'Student');
    const ch: MockCharge = { id: uid('chg'), iid: c.iid, studentId: s.id, studentName: studentName(s), feeHeadId: head.id, feeHeadName: head.name, periodLabel: null, description: description.trim(), amount: r2(Number(amount)), discountAmount: 0, paidAmount: 0, dueDate, source: 'ADHOC', status: 'OPEN', createdAt: now(), createdBy: c.user!.name };
    db.charges.push(ch); audit(c, 'CREATE', 'FeeCharge', ch.id, `Ad-hoc charge ${ch.description} ${ch.amount} added to ${studentName(s)}`);
    return ch;
  });
});
route('PATCH', '/fee-charges/:id/cancel', P.FEE_CHARGE_CANCEL, (c) => {
  const ch = find(db.charges, c.params.id!, c, 'Charge');
  require(c.body.reason?.trim(), 'Reason is required', 'reason');
  if (ch.paidAmount > 0) throw new HttpErr(409, 'This charge has payments allocated. Void those payments first.');
  ch.status = 'CANCELLED'; ch.cancelReason = c.body.reason; audit(c, 'CANCEL', 'FeeCharge', ch.id, `Charge "${ch.description}" cancelled: ${c.body.reason}`); return ch;
});
route('PATCH', '/fee-charges/:id/discount', P.FEE_CHARGE_CANCEL, (c) => {
  const ch = find(db.charges, c.params.id!, c, 'Charge');
  const amt = r2(Number(c.body.amount));
  if (!(amt >= 0) || amt > ch.amount - ch.paidAmount) throw bad('Discount cannot exceed the unpaid amount', { amount: 'Too large' });
  ch.discountAmount = amt; ch.status = ch.paidAmount >= ch.amount - amt ? 'PAID' : ch.paidAmount > 0 ? 'PARTIAL' : 'OPEN';
  audit(c, 'DISCOUNT', 'FeeCharge', ch.id, `Discount ${amt} on "${ch.description}": ${c.body.reason}`); return ch;
});

// ------------------------------------------------------------------ payments
const idempotency = new Map<string, any>();
route('GET', '/payments', P.PAYMENT_VIEW, (c) => {
  const q = String(c.query.q ?? '').toLowerCase();
  let list = tenant(db.payments, c);
  if (c.query.from) list = list.filter((p) => p.paidOn >= c.query.from);
  if (c.query.to) list = list.filter((p) => p.paidOn <= c.query.to);
  if (c.query.mode) list = list.filter((p) => p.mode === c.query.mode);
  if (c.query.status) list = list.filter((p) => p.status === c.query.status);
  if (c.query.studentId) list = list.filter((p) => p.studentId === c.query.studentId);
  if (q) list = list.filter((p) => `${p.studentName} ${p.receiptNo} ${p.admissionNo} ${p.referenceNo ?? ''} ${p.payerName ?? ''}`.toLowerCase().includes(q));
  return page([...list].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.receiptNo.localeCompare(a.receiptNo)), c.query);
});
route('GET', '/payments/:id', P.PAYMENT_VIEW, (c) => find(db.payments, c.params.id!, c, 'Payment'));
route('POST', '/payments', P.PAYMENT_RECORD, (c) => {
  const key = c.query.__idem as string | undefined;
  if (key && idempotency.has(key)) return idempotency.get(key);
  const b = c.body; const amount = r2(Number(b.amount));
  const e: Record<string, string> = {};
  if (!(amount > 0)) e.amount = 'Amount must be greater than 0';
  if (amount > 10_000_000) e.amount = 'Amount looks too large';
  if (!b.paidOn || b.paidOn > today()) e.paidOn = 'Payment date cannot be in the future';
  if (b.referenceNo && String(b.referenceNo).length > 60) e.referenceNo = 'Too long';
  if (b.payerName && String(b.payerName).length > 80) e.payerName = 'Too long';
  if (Object.keys(e).length) throw bad('Please fix the highlighted fields', e);
  const s = find(db.students, b.studentId, c, 'Student');
  if (b.allocation === 'MANUAL') {
    const sum = r2((b.allocations ?? []).reduce((t: number, a: any) => t + Number(a.amount), 0));
    if (sum > amount) throw bad('Allocated total is more than the payment amount');
  }
  const pay = recordPayment(db, c.iid, s.id, amount, b.mode, b.paidOn, c.user!.name, b.allocation === 'MANUAL' ? b.allocations : undefined, now(), b.referenceNo?.trim() || undefined, b.remarks, b.payerName?.trim() || undefined);
  audit(c, 'CREATE', 'Payment', pay.id, `Payment ${pay.receiptNo} of ${amount} recorded for ${pay.studentName}`);
  if (key) idempotency.set(key, pay);
  return pay;
});
route('POST', '/payments/:id/void', P.PAYMENT_VOID, (c) => {
  const p = find(db.payments, c.params.id!, c, 'Payment');
  require(c.body.reason?.trim()?.length >= 5, 'Please give a reason (min 5 characters)', 'reason');
  if (p.status === 'VOID') throw new HttpErr(409, 'Payment is already void');
  p.allocations.forEach((a) => { const ch = db.charges.find((x) => x.id === a.chargeId); if (ch) { ch.paidAmount = r2(ch.paidAmount - a.amount); ch.status = ch.paidAmount <= 0 ? 'OPEN' : 'PARTIAL'; } });
  p.status = 'VOID'; p.voidReason = c.body.reason; p.advanceAmount = 0;
  audit(c, 'VOID', 'Payment', p.id, `Payment ${p.receiptNo} voided: ${c.body.reason}`); return p;
});
route('POST', '/payments/:id/email-receipt', P.PAYMENT_VIEW, (c) => { const p = find(db.payments, c.params.id!, c, 'Payment'); return { message: `Receipt ${p.receiptNo} emailed to the guardian` }; });

// ------------------------------------------------------------------ hostel
const hostelOn = (c: Ctx) => { if (!instOf(c).subscription.modules.includes('HOSTEL')) throw new HttpErr(403, 'Hostel module is not part of your plan'); };

// ------------------------------------------------------------------ hostel wardens
const WARDEN_ROLES = ['WARDEN', 'ASSISTANT', 'NIGHT', 'SECURITY'];
function cleanWardens(c: Ctx, list: any, type: string) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw bad('wardens must be a list');
  if (list.length > 6) throw bad('Maximum 6 wardens per hostel');
  const out = list.map((w: any, i: number) => {
    const st = w.staffId ? tenant(db.staff, c).find((x) => x.id === w.staffId) : null;
    if (w.staffId && !st) throw bad(`Warden ${i + 1}: staff member not found`);
    const name = String(w.name ?? st?.name ?? '').trim().slice(0, 80);
    const phone = String(w.phone || st?.phone || '').trim();
    if (!name) throw bad(`Warden ${i + 1}: name is required`, { [`wardens.${i}.name`]: 'Required' });
    if (!normalizePhone(phone)) throw bad(`Warden ${i + 1}: enter a valid 10-digit mobile number`, { [`wardens.${i}.phone`]: 'Invalid mobile' });
    return { id: w.id || uid('wdn'), staffId: st?.id ?? null, name, phone: phone.replace(/[^\d+]/g, ''), role: WARDEN_ROLES.includes(w.role) ? w.role : 'WARDEN', duty: w.duty ? String(w.duty).trim().slice(0, 60) : undefined, gender: w.gender ?? st?.gender ?? (type === 'GIRLS' ? 'FEMALE' : type === 'BOYS' ? 'MALE' : undefined), isPrimary: !!w.isPrimary };
  });
  if (out.length && !out.some((w: any) => w.isPrimary)) out[0].isPrimary = true;
  let seen = false; out.forEach((w: any) => { if (w.isPrimary) { if (seen) w.isPrimary = false; seen = true; } });
  return out.sort((a: any, b: any) => Number(b.isPrimary) - Number(a.isPrimary));
}
/** Live warden details: a linked staff member's current name and phone win over the stored copy. */
const wardensOf = (h: any) => (h.wardens ?? (h.wardenName ? [{ id: `${h.id}_w`, name: h.wardenName, phone: h.wardenPhone ?? '', role: 'WARDEN', isPrimary: true }] : [])).map((w: any) => {
  const st = w.staffId ? db.staff.find((x) => x.id === w.staffId && x.status === 'ACTIVE') : null;
  return st ? { ...w, name: st.name, phone: st.phone || w.phone, gender: st.gender } : w;
});
const hostelView = (h: any) => { const wardens = wardensOf(h); return { ...h, wardens, wardenName: wardens[0]?.name, wardenPhone: wardens[0]?.phone, ...hostelStats(h.id) }; };
/** Every logged-in user of the institution (teacher, employee, admin) can see whom to call. */
route('GET', '/hostels/wardens', undefined, (c) => { hostelOn(c); return tenant(db.hostels, c).filter((h) => h.status === 'ACTIVE').flatMap((h) => wardensOf(h).map((w: any) => ({ ...w, hostelId: h.id, hostelName: h.name, hostelType: h.type, address: h.address }))); });
route('GET', '/hostels', P.HOSTEL_VIEW, (c) => { hostelOn(c); return tenant(db.hostels, c).map(hostelView); });
route('POST', '/hostels', P.HOSTEL_MANAGE, (c) => { hostelOn(c); require(c.body.name?.trim(), 'Name is required', 'name'); const wardens = cleanWardens(c, c.body.wardens ?? [], c.body.type); const h = { ...c.body, wardens, wardenName: wardens?.[0]?.name, wardenPhone: wardens?.[0]?.phone, id: uid('hos'), iid: c.iid, status: c.body.status ?? 'ACTIVE' }; db.hostels.push(h); audit(c, 'CREATE', 'Hostel', h.id, `Hostel ${h.name} created`); return hostelView(h); });
route('PUT', '/hostels/:id', P.HOSTEL_MANAGE, (c) => { const h = find(db.hostels, c.params.id!, c, 'Hostel'); const { name, type, address, floors, defaultRent, depositAmount, status } = c.body; Object.assign(h, { name, type, address, floors, defaultRent, depositAmount, status }); const w = cleanWardens(c, c.body.wardens, type); if (w) { const before = (h.wardens ?? []).map((x: any) => x.name).join(', '); h.wardens = w; h.wardenName = w[0]?.name; h.wardenPhone = w[0]?.phone; if (before !== w.map((x: any) => x.name).join(', ')) audit(c, 'UPDATE', 'Hostel', h.id, `Wardens of ${h.name}: ${w.map((x: any) => `${x.name} (${x.role.toLowerCase()})`).join(', ') || 'none'}`); } return hostelView(h); });
route('DELETE', '/hostels/:id', P.HOSTEL_MANAGE, (c) => { const h = find(db.hostels, c.params.id!, c, 'Hostel'); if (db.allocations.some((a) => a.hostelId === h.id && a.status === 'ACTIVE')) throw new HttpErr(409, 'Hostel has students. Vacate or transfer them first.'); const roomIds = db.rooms.filter((r) => r.hostelId === h.id).map((r) => r.id); db.beds = db.beds.filter((b) => !roomIds.includes(b.roomId)); db.rooms = db.rooms.filter((r) => r.hostelId !== h.id); db.hostels = db.hostels.filter((x) => x !== h); audit(c, 'DELETE', 'Hostel', h.id, `Hostel ${h.name} deleted`); return {}; });
route('GET', '/hostels/:id/rooms', P.HOSTEL_VIEW, (c) => { find(db.hostels, c.params.id!, c, 'Hostel'); return db.rooms.filter((r) => r.hostelId === c.params.id).sort((a, b) => a.floorNo - b.floorNo || a.roomNo.localeCompare(b.roomNo, undefined, { numeric: true })).map(roomWithBeds); });
route('POST', '/hostels/:id/rooms', P.HOSTEL_MANAGE, (c) => {
  const h = find(db.hostels, c.params.id!, c, 'Hostel'); const b = c.body;
  require(String(b.roomNo ?? '').trim(), 'Room number is required', 'roomNo');
  if (db.rooms.some((r) => r.hostelId === h.id && r.roomNo === String(b.roomNo).trim())) throw bad('Room number already exists in this hostel', { roomNo: 'Already exists' });
  const cap = Math.min(Math.max(Number(b.capacity ?? 1), 1), 30);
  const room = { id: uid('room'), iid: c.iid, hostelId: h.id, floorNo: Number(b.floorNo ?? 1), roomNo: String(b.roomNo).trim(), roomType: b.roomType, capacity: cap, amenities: b.amenities ?? [], monthlyRent: Number(b.monthlyRent ?? h.defaultRent), status: b.status ?? 'ACTIVE' };
  db.rooms.push(room);
  for (let i = 0; i < cap; i++) db.beds.push({ id: uid('bed'), iid: c.iid, roomId: room.id, label: i < 26 ? String.fromCharCode(65 + i) : String(i + 1), status: 'AVAILABLE', rentOverride: null });
  audit(c, 'CREATE', 'Room', room.id, `Room ${room.roomNo} (${cap} beds) added to ${h.name}`); return roomWithBeds(room);
});
route('PUT', '/hostels/:id/rooms/:rid', P.HOSTEL_MANAGE, (c) => { const r = find(db.rooms, c.params.rid!, c, 'Room'); const { roomNo, floorNo, roomType, amenities, monthlyRent, status } = c.body; Object.assign(r, { roomNo, floorNo: Number(floorNo), roomType, amenities, monthlyRent: Number(monthlyRent), status }); r.capacity = db.beds.filter((b) => b.roomId === r.id).length; return roomWithBeds(r); });
route('DELETE', '/hostels/:id/rooms/:rid', P.HOSTEL_MANAGE, (c) => { const r = find(db.rooms, c.params.rid!, c, 'Room'); const beds = db.beds.filter((b) => b.roomId === r.id); if (beds.some((b) => db.allocations.some((a) => a.bedId === b.id && a.status === 'ACTIVE'))) throw new HttpErr(409, 'Room has occupied beds. Transfer or vacate the students first.'); db.beds = db.beds.filter((b) => b.roomId !== r.id); db.rooms = db.rooms.filter((x) => x !== r); audit(c, 'DELETE', 'Room', r.id, `Room ${r.roomNo} deleted`); return {}; });
route('POST', '/hostels/:id/rooms/bulk', P.HOSTEL_MANAGE, (c) => {
  const h = find(db.hostels, c.params.id!, c, 'Hostel'); const b = c.body; let created = 0;
  const total = (b.floorTo - b.floorFrom + 1) * b.roomsPerFloor;
  if (total > 500 || b.bedsPerRoom > 30) throw bad('Too many rooms/beds in one go (max 500 rooms, 30 beds each)');
  for (let f = Number(b.floorFrom); f <= Number(b.floorTo); f++) for (let i = 0; i < Number(b.roomsPerFloor); i++) {
    const roomNo = String(f * 100 + Number(b.startNumber) + i);
    if (db.rooms.some((r) => r.hostelId === h.id && r.roomNo === roomNo)) continue;
    const room = { id: uid('room'), iid: c.iid, hostelId: h.id, floorNo: f, roomNo, roomType: b.roomType, capacity: Number(b.bedsPerRoom), amenities: [], monthlyRent: Number(b.monthlyRent), status: 'ACTIVE' as const };
    db.rooms.push(room); created++;
    for (let k = 0; k < Number(b.bedsPerRoom); k++) db.beds.push({ id: uid('bed'), iid: c.iid, roomId: room.id, label: b.bedLabels === 'LETTERS' ? String.fromCharCode(65 + k) : String(k + 1), status: 'AVAILABLE', rentOverride: null });
  }
  audit(c, 'CREATE', 'Room', '-', `${created} rooms bulk-created in ${h.name}`); return { created };
});
route('POST', '/rooms/:rid/beds', P.HOSTEL_MANAGE, (c) => { const r = find(db.rooms, c.params.rid!, c, 'Room'); const label = String(c.body.label ?? '').trim(); require(label, 'Bed label is required', 'label'); if (db.beds.some((b) => b.roomId === r.id && b.label === label)) throw bad('Bed label already exists in this room'); const bed = { id: uid('bed'), iid: c.iid, roomId: r.id, label, status: 'AVAILABLE' as const, rentOverride: null }; db.beds.push(bed); r.capacity++; return bed; });
route('PUT', '/rooms/:rid/beds/:bid', P.HOSTEL_MANAGE, (c) => { const b = find(db.beds, c.params.bid!, c, 'Bed'); if (c.body.status === 'BLOCKED' && db.allocations.some((a) => a.bedId === b.id && a.status === 'ACTIVE')) throw new HttpErr(409, 'Cannot block an occupied bed'); Object.assign(b, { label: c.body.label ?? b.label, status: c.body.status ?? b.status, rentOverride: c.body.rentOverride ?? b.rentOverride }); return b; });
route('DELETE', '/rooms/:rid/beds/:bid', P.HOSTEL_MANAGE, (c) => { const b = find(db.beds, c.params.bid!, c, 'Bed'); if (db.allocations.some((a) => a.bedId === b.id && a.status === 'ACTIVE')) throw new HttpErr(409, 'Bed is occupied. Transfer or vacate the student first.'); db.beds = db.beds.filter((x) => x !== b); const r = db.rooms.find((x) => x.id === b.roomId); if (r) r.capacity--; audit(c, 'DELETE', 'Bed', b.id, `Bed ${b.label} deleted`); return {}; });
route('GET', '/hostels/:id/occupancy-map', P.HOSTEL_VIEW, (c) => {
  hostelOn(c);
  const h = find(db.hostels, c.params.id!, c, 'Hostel'); const days = instOf(c).settings.hostelEndingSoonDays;
  let rooms = db.rooms.filter((r) => r.hostelId === h.id);
  const allBeds = db.beds.filter((b) => rooms.some((r) => r.id === b.roomId));
  if (c.query.floor) rooms = rooms.filter((r) => r.floorNo === Number(c.query.floor));
  const occ = allBeds.map((b) => ({ b, o: bedOccupancy(b.id) }));
  const t = today();
  const stats = {
    totalBeds: allBeds.length, occupied: occ.filter((x) => x.o).length, blocked: allBeds.filter((b) => b.status === 'BLOCKED').length,
    vacant: occ.filter((x) => !x.o && x.b.status !== 'BLOCKED').length,
    endingSoon: occ.filter((x) => x.o?.plannedEndDate && daysBetween(t, x.o.plannedEndDate) >= 0 && daysBetween(t, x.o.plannedEndDate) <= days).length,
    overstay: occ.filter((x) => x.o?.plannedEndDate && daysBetween(t, x.o.plannedEndDate) < 0).length,
    occupancyPct: allBeds.length ? Math.round((occ.filter((x) => x.o).length / allBeds.length) * 100) : 0,
    hostelDue: r2(occ.reduce((s, x) => s + (x.o?.due ?? 0), 0)),
  };
  return { hostel: { ...h, ...hostelStats(h.id) }, rooms: rooms.sort((a, b) => a.floorNo - b.floorNo || a.roomNo.localeCompare(b.roomNo, undefined, { numeric: true })).map(roomWithBeds), stats, endingSoonDays: days };
});
route('GET', '/hostel-allocations', P.HOSTEL_VIEW, (c) => {
  let list = tenant(db.allocations, c);
  if (c.query.status) list = list.filter((a) => a.status === c.query.status);
  if (c.query.hostelId) list = list.filter((a) => a.hostelId === c.query.hostelId);
  const q = String(c.query.q ?? '').toLowerCase();
  if (q) list = list.filter((a) => `${a.studentName} ${a.admissionNo} ${a.roomNo}`.toLowerCase().includes(q));
  return [...list].sort((a, b) => (a.plannedEndDate ?? '9999').localeCompare(b.plannedEndDate ?? '9999'));
});
route('GET', '/students/:id/hostel-allocations', P.STUDENT_VIEW, (c) => { find(db.students, c.params.id!, c, 'Student'); return db.allocations.filter((a) => a.studentId === c.params.id).sort((a, b) => b.startDate.localeCompare(a.startDate)); });

function createAllocation(c: Ctx, studentId: string, bedId: string, startDate: string, plannedEndDate: string | null, monthlyRent: number, deposit: number, prevId: string | null, remarks?: string) {
  const s = find(db.students, studentId, c, 'Student');
  const bed = find(db.beds, bedId, c, 'Bed');
  if (bed.status === 'BLOCKED') throw new HttpErr(409, 'This bed is blocked');
  if (db.allocations.some((a) => a.bedId === bed.id && a.status === 'ACTIVE')) throw new HttpErr(409, 'This bed was just taken by someone else. Pick another bed.');
  if (db.allocations.some((a) => a.studentId === s.id && a.status === 'ACTIVE')) throw new HttpErr(409, 'Student already has a hostel bed. Use Transfer instead.');
  if (plannedEndDate && plannedEndDate < startDate) throw bad('End date must be after start date', { plannedEndDate: 'Must be after start date' });
  const room = db.rooms.find((r) => r.id === bed.roomId)!; const h = db.hostels.find((x) => x.id === room.hostelId)!;
  const a = { id: uid('alc'), iid: c.iid, studentId: s.id, studentName: studentName(s), admissionNo: s.admissionNo, hostelId: h.id, hostelName: h.name, roomId: room.id, roomNo: room.roomNo, bedId: bed.id, bedLabel: bed.label, startDate, plannedEndDate, actualEndDate: null, monthlyRent, deposit, status: 'ACTIVE' as const, previousAllocationId: prevId, remarks };
  db.allocations.push(a);
  if (!instOf(c).subscription.modules.includes('FEES')) return a; // hostel-only plans: no fee ledger
  const heads = tenant(db.feeHeads, c);
  const rent = heads.find((x) => x.name === 'Hostel Rent'); const dep = heads.find((x) => x.name === 'Hostel Security Deposit');
  const base = { iid: c.iid, studentId: s.id, studentName: a.studentName, discountAmount: 0, paidAmount: 0, source: 'HOSTEL' as const, status: 'OPEN' as const, createdAt: now(), createdBy: c.user!.name, allocationId: a.id };
  if (deposit > 0 && dep && !prevId) db.charges.push({ ...base, id: uid('chg'), feeHeadId: dep.id, feeHeadName: dep.name, periodLabel: null, description: `Hostel security deposit - Room ${room.roomNo} Bed ${bed.label}`, amount: deposit, dueDate: startDate });
  if (rent) {
    const d = new Date(startDate); const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const amount = r2((monthlyRent * (dim - d.getDate() + 1)) / dim);
    const period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    db.charges.push({ ...base, id: uid('chg'), feeHeadId: rent.id, feeHeadName: rent.name, periodLabel: period, description: `Hostel rent - ${period} (pro-rata from ${startDate}) - Room ${room.roomNo} Bed ${bed.label}`, amount, dueDate: startDate });
  }
  return a;
}
route('POST', '/hostel-allocations', P.HOSTEL_ALLOCATE, (c) => {
  hostelOn(c); const b = c.body;
  require(b.startDate, 'Start date is required', 'startDate');
  const a = createAllocation(c, b.studentId, b.bedId, b.startDate, b.plannedEndDate || null, r2(Number(b.monthlyRent)), r2(Number(b.deposit ?? 0)), null, b.remarks);
  audit(c, 'ALLOCATE', 'HostelAllocation', a.id, `${a.studentName} allocated ${a.hostelName} room ${a.roomNo} bed ${a.bedLabel}`); return a;
});
route('POST', '/hostel-allocations/:id/transfer', P.HOSTEL_ALLOCATE, (c) => {
  const old = find(db.allocations, c.params.id!, c, 'Allocation');
  if (old.status !== 'ACTIVE') throw new HttpErr(409, 'Only active allocations can be transferred');
  if (c.body.newBedId === old.bedId) throw bad('Choose a different bed');
  old.status = 'TRANSFERRED'; old.actualEndDate = c.body.transferDate;
  try {
    const a = createAllocation(c, old.studentId, c.body.newBedId, c.body.transferDate, old.plannedEndDate ?? null, r2(Number(c.body.monthlyRent)), old.deposit, old.id);
    db.charges.filter((x) => x.allocationId === old.id && x.feeHeadName === 'Hostel Security Deposit').forEach((x) => (x.allocationId = a.id));
    audit(c, 'TRANSFER', 'HostelAllocation', a.id, `${a.studentName} moved from ${old.roomNo}-${old.bedLabel} to ${a.roomNo}-${a.bedLabel}`); return a;
  } catch (e) { old.status = 'ACTIVE'; old.actualEndDate = null; throw e; }
});
route('POST', '/hostel-allocations/:id/extend', P.HOSTEL_ALLOCATE, (c) => { const a = find(db.allocations, c.params.id!, c, 'Allocation'); if (c.body.plannedEndDate < a.startDate) throw bad('End date must be after start date'); a.plannedEndDate = c.body.plannedEndDate; audit(c, 'EXTEND', 'HostelAllocation', a.id, `${a.studentName} stay extended to ${a.plannedEndDate}`); return a; });
route('POST', '/hostel-allocations/:id/vacate', P.HOSTEL_ALLOCATE, (c) => {
  const a = find(db.allocations, c.params.id!, c, 'Allocation');
  if (a.status !== 'ACTIVE') throw new HttpErr(409, 'Allocation is not active');
  if (c.body.actualEndDate < a.startDate) throw bad('Leaving date is before the start date');
  a.status = 'ENDED'; a.actualEndDate = c.body.actualEndDate; a.remarks = c.body.remarks;
  db.charges.filter((x) => x.allocationId === a.id && x.status === 'OPEN' && x.dueDate > c.body.actualEndDate && x.feeHeadName === 'Hostel Rent').forEach((x) => { x.status = 'CANCELLED'; x.cancelReason = 'Student vacated'; });
  if (c.body.refundDeposit) db.charges.filter((x) => x.allocationId === a.id && x.feeHeadName === 'Hostel Security Deposit' && x.paidAmount === 0 && x.status === 'OPEN').forEach((x) => { x.status = 'CANCELLED'; x.cancelReason = 'Deposit waived on vacate'; });
  audit(c, 'VACATE', 'HostelAllocation', a.id, `${a.studentName} vacated ${a.roomNo}-${a.bedLabel}${c.body.refundDeposit ? ' (deposit refund requested)' : ''}`); return a;
});
route('POST', '/hostel-allocations/:id/cancel', P.HOSTEL_ALLOCATE, (c) => {
  const a = find(db.allocations, c.params.id!, c, 'Allocation');
  if (db.charges.some((x) => x.allocationId === a.id && x.paidAmount > 0)) throw new HttpErr(409, 'Payments exist for this allocation. Use Vacate instead.');
  a.status = 'CANCELLED'; a.actualEndDate = today();
  db.charges.filter((x) => x.allocationId === a.id).forEach((x) => { x.status = 'CANCELLED'; x.cancelReason = 'Allocation cancelled'; });
  audit(c, 'CANCEL', 'HostelAllocation', a.id, `Allocation for ${a.studentName} cancelled: ${c.body.reason}`); return a;
});

// ------------------------------------------------------------------ reports
route('GET', '/reports/dashboard', P.DASHBOARD_VIEW, (c): DashboardStats => {
  const pays = tenant(db.payments, c).filter((p) => p.status === 'ACTIVE');
  const t = today(); const m = t.slice(0, 7);
  const students = tenant(db.students, c);
  const trend: { month: string; amount: number }[] = [];
  for (let k = 5; k >= 0; k--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); const key = toISODate(d).slice(0, 7); trend.push({ month: d.toLocaleString('en-IN', { month: 'short' }), amount: r2(pays.filter((p) => p.paidOn.startsWith(key)).reduce((s, p) => s + p.amount, 0)) }); }
  const byClass = tenant(db.classes, c).map((cl) => ({ className: cl.name, amount: r2(students.filter((s) => s.classId === cl.id).reduce((s, st) => s + studentDue(st.id), 0)) }));
  const modes: Record<string, number> = {}; pays.filter((p) => p.paidOn.startsWith(m)).forEach((p) => (modes[p.mode] = (modes[p.mode] ?? 0) + p.amount));
  const inst = instOf(c);
  const beds = db.beds.filter((b) => b.iid === c.iid);
  const occ = beds.map((b) => bedOccupancy(b.id)).filter(Boolean);
  return {
    totalStudents: students.length, activeStudents: students.filter((s) => s.status === 'ACTIVE').length, totalTeachers: tenant(db.staff, c).filter((x) => x.status === 'ACTIVE').length,
    todayCollection: r2(pays.filter((p) => p.paidOn === t).reduce((s, p) => s + p.amount, 0)),
    monthCollection: r2(pays.filter((p) => p.paidOn.startsWith(m)).reduce((s, p) => s + p.amount, 0)),
    totalOutstanding: r2(students.reduce((s, st) => s + studentDue(st.id), 0)),
    overdueStudents: students.filter((st) => db.charges.some((ch) => ch.studentId === st.id && dueOf(ch) > 0 && ch.dueDate < t)).length,
    monthlyTrend: trend, classOutstanding: byClass, modeSplit: Object.entries(modes).map(([mode, amount]) => ({ mode, amount: r2(amount) })),
    recentPayments: [...pays].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.receiptNo.localeCompare(a.receiptNo)).slice(0, 6),
    ...extraDashboard(c),
    hostel: inst.subscription.modules.includes('HOSTEL') ? { totalBeds: beds.length, occupied: occ.length, endingSoon: occ.filter((o) => o!.plannedEndDate && daysBetween(t, o!.plannedEndDate) >= 0 && daysBetween(t, o!.plannedEndDate) <= inst.settings.hostelEndingSoonDays).length } : null,
  };
});
route('GET', '/reports/defaulters', P.REPORT_VIEW, (c) => {
  const t = today();
  return tenant(db.students, c).filter((s) => s.status === 'ACTIVE' && (!c.query.classId || s.classId === c.query.classId)).map((s) => {
    const overdue = db.charges.filter((ch) => ch.studentId === s.id && dueOf(ch) > 0 && ch.dueDate < t).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const due = r2(overdue.reduce((x, ch) => x + dueOf(ch), 0));
    return { studentId: s.id, studentName: studentName(s), admissionNo: s.admissionNo, className: className(s.classId), phone: s.guardians.find((g) => g.isPrimary)?.phone ?? s.phone, due, oldestDueDate: overdue[0]?.dueDate ?? t, daysOverdue: overdue[0] ? daysBetween(overdue[0].dueDate, t) : 0 };
  }).filter((r) => r.due > Number(c.query.minDue ?? 0)).sort((a, b) => b.due - a.due);
});
route('POST', '/reports/defaulters/remind', P.REPORT_VIEW, (c) => { audit(c, 'SEND', 'Reminder', '-', `Fee reminders sent to ${c.body.studentIds.length} students`); return { sent: c.body.studentIds.length }; });
route('GET', '/reports/collections', P.REPORT_VIEW, (c) => {
  const { from, to } = c.query;
  const pays = tenant(db.payments, c).filter((p) => p.status === 'ACTIVE' && p.paidOn >= from && p.paidOn <= to).sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  const byMode: Record<string, number> = {}; const byHead: Record<string, number> = {};
  pays.forEach((p) => { byMode[p.mode] = (byMode[p.mode] ?? 0) + p.amount; p.allocations.forEach((a) => { const h = db.charges.find((x) => x.id === a.chargeId)?.feeHeadName ?? 'Other'; byHead[h] = (byHead[h] ?? 0) + a.amount; }); if (p.advanceAmount) byHead['Advance'] = (byHead['Advance'] ?? 0) + p.advanceAmount; });
  return { from, to, total: r2(pays.reduce((s, p) => s + p.amount, 0)), byMode: Object.entries(byMode).map(([mode, amount]) => ({ mode, amount: r2(amount) })), byHead: Object.entries(byHead).map(([head, amount]) => ({ head, amount: r2(amount) })), payments: pays };
});

// ------------------------------------------------------------------ users, audit, platform
route('GET', '/users', P.USER_MANAGE, (c) => db.users.filter((u) => u.iid === c.iid).map(publicUser));
route('POST', '/users', P.USER_MANAGE, (c) => {
  const email = String(c.body.email ?? '').toLowerCase();
  require(/^\S+@\S+\.\S+$/.test(email), 'Valid email required', 'email');
  if (db.users.some((u) => u.email === email && u.iid === c.iid)) throw bad('User already exists', { email: 'Already exists' });
  const roles = (c.body.roles as Role[]).filter((r) => !r.startsWith('SUPER') && !r.startsWith('COMPANY'));
  require(/^[6-9]\d{9}$/.test(String(c.body.phone ?? '')), 'Enter a valid 10-digit mobile number', 'phone');
  const u: MockUser = { id: uid('u'), iid: c.iid, name: c.body.name, email, roles, permissions: [], status: 'INVITED', password: crypto.randomUUID(), failed: 0, phone: c.body.phone };
  db.users.push(u);
  audit(c, 'INVITE', 'User', u.id, `User ${email} invited as ${roles.join(', ')}`); return { ...publicUser(u), inviteLink: inviteLink(u) };
});
route('PUT', '/users/:id', P.USER_MANAGE, (c) => {
  const u = db.users.find((x) => x.id === c.params.id && x.iid === c.iid); if (!u) throw notFound('User');
  if (u.id === c.user!.id && (!c.body.roles.includes('INSTITUTION_ADMIN') || c.body.status === 'DISABLED')) throw bad('You cannot remove your own admin access');
  u.roles = (c.body.roles as Role[]).filter((r) => !r.startsWith('SUPER') && !r.startsWith('COMPANY')); u.status = u.status === 'INVITED' && c.body.status === 'ACTIVE' ? 'INVITED' : c.body.status;
  audit(c, 'UPDATE', 'User', u.id, `User ${u.email} updated`); return publicUser(u);
});
route('POST', '/users/:id/link', P.USER_MANAGE, (c) => { const u = db.users.find((x) => x.id === c.params.id && x.iid === c.iid); if (!u) throw notFound('User'); return { link: inviteLink(u) }; });
route('DELETE', '/users/:id', P.USER_MANAGE, (c) => { if (c.params.id === c.user!.id) throw bad('You cannot delete yourself'); const u = db.users.find((x) => x.id === c.params.id && x.iid === c.iid); if (!u) throw notFound('User'); db.users = db.users.filter((x) => x !== u); return {}; });
route('GET', '/audit-logs', P.AUDIT_VIEW, (c) => { const q = String(c.query.q ?? '').toLowerCase(); let list = tenant(db.audit, c); if (c.query.entity) list = list.filter((a) => a.entity === c.query.entity); if (q) list = list.filter((a) => `${a.summary} ${a.userName} ${a.action}`.toLowerCase().includes(q)); return page(list, c.query); });
// ------------------------------------------------------------------ holidays, timetable, sessions, track sheets
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Parse YYYY-MM-DD as a local date (never UTC) so loops never skip or repeat a day. */
const pd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y!, m! - 1, d!); };
const mins = (t?: string | null) => { if (!t || !TIME.test(t)) return null; const [h, m] = t.split(':').map(Number); return h! * 60 + m!; };
const holidayOn = (iid: string, date: string) => db.holidays.find((h) => h.iid === iid && h.date === date && h.type === 'HOLIDAY');
const shiftOf = (c: Ctx, s: any) => s.shift ?? instOf(c).settings.defaultShift ?? { start: '09:00', end: '17:00', graceMinutes: 10 };
function lateBy(shift: any, checkIn?: string | null) { const a = mins(checkIn); const b = mins(shift.start); return a === null || b === null ? 0 : Math.max(0, a - b - (shift.graceMinutes ?? 0)); }
function assertTimes(start: string, end: string) { if (mins(start) === null || mins(end) === null) throw bad('Times must be HH:mm'); if (mins(end)! <= mins(start)!) throw bad('End time must be after start time', { endTime: 'Must be after start' }); }

route('GET', '/holidays', undefined, (c) => tenant(db.holidays, c).filter((h) => (!c.query.from || h.date >= c.query.from) && (!c.query.to || h.date <= c.query.to)).sort((a, b) => a.date.localeCompare(b.date)).map(({ iid: _i, ...h }) => { void _i; return h; }));
const saveHol = (c: Ctx, h: any) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.body.date ?? '')) throw bad('Date is required', { date: 'Required' });
  if (!c.body.name?.trim()) throw bad('Name is required', { name: 'Required' });
  if (tenant(db.holidays, c).some((x) => x.date === c.body.date && x.id !== h?.id && x.type === 'HOLIDAY' && c.body.type === 'HOLIDAY')) throw bad('A holiday already exists on this date');
  return { date: c.body.date, name: c.body.name.trim().slice(0, 80), type: c.body.type === 'EVENT' ? 'EVENT' : 'HOLIDAY' };
};
route('POST', '/holidays', P.ACADEMIC_MANAGE, (c) => { const h = { id: uid('hol'), iid: c.iid, ...saveHol(c, null) } as any; db.holidays.push(h); audit(c, 'CREATE', 'Holiday', h.id, `${h.type === 'EVENT' ? 'Event' : 'Holiday'} "${h.name}" on ${h.date}`); return h; });
route('PUT', '/holidays/:id', P.ACADEMIC_MANAGE, (c) => { const h = find(db.holidays, c.params.id!, c, 'Holiday'); Object.assign(h, saveHol(c, h)); audit(c, 'UPDATE', 'Holiday', h.id, `Holiday "${h.name}" updated`); return h; });
route('DELETE', '/holidays/:id', P.ACADEMIC_MANAGE, (c) => { const h = find(db.holidays, c.params.id!, c, 'Holiday'); db.holidays = db.holidays.filter((x) => x !== h); audit(c, 'DELETE', 'Holiday', h.id, `Holiday "${h.name}" (${h.date}) removed`); return {}; });

const slotView = (t: any) => {
  const cls = db.classes.find((x) => x.id === t.classId);
  return { ...t, iid: undefined, className: cls?.name, sectionName: cls?.sections.find((x) => x.id === t.sectionId)?.name, subjectName: db.subjects.find((x) => x.id === t.subjectId)?.name, staffName: db.staff.find((x) => x.id === t.staffId)?.name };
};
route('GET', '/timetable', undefined, (c) => db.timetable.filter((t) => t.iid === c.iid && (!c.query.classId || t.classId === c.query.classId) && (!c.query.staffId || t.staffId === c.query.staffId)).sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)).map(slotView));
function validateSlot(c: Ctx, b: any, selfId?: string) {
  find(db.classes, b.classId, c, 'Class');
  if (b.staffId) find(db.staff, b.staffId, c, 'Teacher');
  if (!(Number(b.dayOfWeek) >= 0 && Number(b.dayOfWeek) <= 6)) throw bad('Choose a day');
  assertTimes(b.startTime, b.endTime);
  const ov = (t: any) => t.dayOfWeek === Number(b.dayOfWeek) && t.id !== selfId && mins(t.startTime)! < mins(b.endTime)! && mins(b.startTime)! < mins(t.endTime)!;
  const others = db.timetable.filter((t) => t.iid === c.iid && ov(t));
  const clsClash = others.find((t) => t.classId === b.classId && (!b.sectionId || !t.sectionId || t.sectionId === b.sectionId));
  if (clsClash) throw new HttpErr(409, `${className(b.classId)} already has ${db.subjects.find((s) => s.id === clsClash.subjectId)?.name ?? 'a class'} at ${clsClash.startTime}-${clsClash.endTime} on this day.`);
  const tClash = b.staffId && others.find((t) => t.staffId === b.staffId);
  if (tClash) throw new HttpErr(409, `${db.staff.find((s) => s.id === b.staffId)?.name} is already teaching ${className(tClash.classId)} at ${tClash.startTime}-${tClash.endTime} on this day.`);
  const roomClash = b.room?.trim() && others.find((t) => t.room?.toLowerCase() === b.room.trim().toLowerCase());
  if (roomClash) throw new HttpErr(409, `${b.room} is already used by ${className(roomClash.classId)} at ${roomClash.startTime}-${roomClash.endTime}.`);
}
const slotFields = (b: any) => ({ classId: b.classId, sectionId: b.sectionId || null, subjectId: b.subjectId || null, staffId: b.staffId || null, dayOfWeek: Number(b.dayOfWeek), startTime: b.startTime, endTime: b.endTime, room: b.room?.trim() || undefined, effectiveFrom: b.effectiveFrom || null, effectiveTo: b.effectiveTo || null });
route('POST', '/timetable', P.ACADEMIC_MANAGE, (c) => { validateSlot(c, c.body); const t = { id: uid('tt'), iid: c.iid, ...slotFields(c.body) }; db.timetable.push(t); audit(c, 'CREATE', 'Timetable', t.id, `Class slot ${className(t.classId)} ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.dayOfWeek]} ${t.startTime}-${t.endTime}`); return slotView(t); });
route('PUT', '/timetable/:id', P.ACADEMIC_MANAGE, (c) => { const t = db.timetable.find((x) => x.id === c.params.id && x.iid === c.iid); if (!t) throw notFound('Slot'); validateSlot(c, c.body, t.id); const before = `${t.startTime}-${t.endTime}`; Object.assign(t, slotFields(c.body)); audit(c, 'UPDATE', 'Timetable', t.id, `Class slot ${className(t.classId)} changed (${before} -> ${t.startTime}-${t.endTime})`); return slotView(t); });
route('DELETE', '/timetable/:id', P.ACADEMIC_MANAGE, (c) => { const t = db.timetable.find((x) => x.id === c.params.id && x.iid === c.iid); if (!t) throw notFound('Slot'); db.timetable = db.timetable.filter((x) => x !== t); audit(c, 'DELETE', 'Timetable', t.id, `Class slot ${className(t.classId)} ${t.startTime}-${t.endTime} removed (past attendance kept)`); return {}; });

/** Expands the weekly timetable + date overrides + holidays into real dated sessions. */
function sessionsFor(iid: string, from: string, to: string, f: { classId?: string; staffId?: string } = {}) {
  const out: any[] = [];
  for (let d = pd(from); toISODate(d) <= to; d.setDate(d.getDate() + 1)) {
    const date = toISODate(d); const dow = d.getDay(); const hol = holidayOn(iid, date);
    const ovs = db.overrides.filter((o) => o.iid === iid && o.date === date);
    for (const t of db.timetable.filter((x) => x.iid === iid && x.dayOfWeek === dow && (!x.effectiveFrom || x.effectiveFrom <= date) && (!x.effectiveTo || x.effectiveTo >= date))) {
      const o = ovs.find((x) => x.slotId === t.id);
      const key = `${date}_${t.id}`;
      const base = { key, date, slotId: t.id, overrideId: o?.id ?? null, classId: t.classId, sectionId: t.sectionId, subjectId: t.subjectId, staffId: t.staffId, startTime: t.startTime, endTime: t.endTime, room: t.room, status: 'SCHEDULED', note: undefined as string | undefined, substitute: false };
      if (o?.type === 'CANCEL') Object.assign(base, { status: 'CANCELLED', note: o.note });
      if (o?.type === 'RESCHEDULE') Object.assign(base, { status: 'RESCHEDULED', startTime: o.startTime, endTime: o.endTime, room: o.room ?? t.room, note: o.note, staffId: o.staffId ?? t.staffId });
      if (o?.type === 'SUBSTITUTE') Object.assign(base, { staffId: o.staffId, substitute: true, note: o.note });
      if (hol && base.status !== 'CANCELLED') Object.assign(base, { status: 'CANCELLED', note: `Holiday: ${hol.name}` });
      out.push(base);
    }
    for (const o of ovs.filter((x) => x.type === 'EXTRA')) out.push({ key: `x_${o.id}`, date, slotId: null, overrideId: o.id, classId: o.classId, sectionId: o.sectionId, subjectId: o.subjectId, staffId: o.staffId, startTime: o.startTime, endTime: o.endTime, room: o.room, status: 'EXTRA', note: o.note, substitute: false });
  }
  return out.filter((s) => (!f.classId || s.classId === f.classId) && (!f.staffId || s.staffId === f.staffId)).map((s) => {
    const log = db.sessionLogs.find((l) => l.iid === iid && l.key === s.key);
    const cls = db.classes.find((x) => x.id === s.classId);
    return { ...s, className: cls?.name ?? '-', sectionName: cls?.sections.find((x) => x.id === s.sectionId)?.name, subjectName: db.subjects.find((x) => x.id === s.subjectId)?.name, staffName: db.staff.find((x) => x.id === s.staffId)?.name, holiday: holidayOn(iid, s.date)?.name ?? null, conducted: log ? { at: log.startedAt, by: log.by, lateMinutes: log.lateMinutes, present: log.present, total: log.total } : null };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}
route('GET', '/sessions', undefined, (c) => {
  const { from, to } = c.query;
  if (!from || !to || to < from) throw bad('from and to dates are required');
  if ((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000 > 62) throw bad('Maximum range is 2 months');
  const me = publicUser(c.user!);
  const mine = String(c.query.mine) === 'true' || (!me.permissions.includes(P.STUDENT_ATTENDANCE) && !me.permissions.includes(P.ACADEMIC_MANAGE));
  const staffId = mine ? me.staffId ?? '__none__' : c.query.staffId;
  return sessionsFor(c.iid, from, to, { classId: c.query.classId, staffId });
});
function findSession(c: Ctx, key: string) {
  const date = key.startsWith('x_') ? db.overrides.find((o) => o.iid === c.iid && `x_${o.id}` === key)?.date : key.slice(0, 10);
  if (!date) throw notFound('Class session');
  const s = sessionsFor(c.iid, date, date).find((x) => x.key === key);
  if (!s) throw notFound('Class session');
  return s;
}
route('POST', '/sessions/overrides', P.ACADEMIC_MANAGE, (c) => {
  const b = c.body;
  if (!['CANCEL', 'EXTRA', 'RESCHEDULE', 'SUBSTITUTE'].includes(b.type)) throw bad('Invalid change type');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? '')) throw bad('Date is required');
  let slot: any = null;
  if (b.type !== 'EXTRA') { slot = db.timetable.find((t) => t.id === b.slotId && t.iid === c.iid); if (!slot) throw notFound('Timetable slot'); }
  const classId = slot?.classId ?? b.classId; find(db.classes, classId, c, 'Class');
  const startTime = b.startTime ?? slot?.startTime; const endTime = b.endTime ?? slot?.endTime; assertTimes(startTime, endTime);
  if (['EXTRA', 'SUBSTITUTE'].includes(b.type) && b.staffId) {
    const busy = sessionsFor(c.iid, b.date, b.date, { staffId: b.staffId }).find((s) => s.status !== 'CANCELLED' && s.slotId !== b.slotId && mins(s.startTime)! < mins(endTime)! && mins(startTime)! < mins(s.endTime)!);
    if (busy) throw new HttpErr(409, `${db.staff.find((x) => x.id === b.staffId)?.name} is already teaching ${busy.className} at ${busy.startTime}-${busy.endTime} that day.`);
  }
  if (b.type !== 'EXTRA') db.overrides = db.overrides.filter((o) => !(o.iid === c.iid && o.slotId === b.slotId && o.date === b.date));
  const o = { id: uid('ovr'), iid: c.iid, type: b.type, date: b.date, slotId: slot?.id ?? null, classId, sectionId: b.sectionId ?? slot?.sectionId ?? null, subjectId: b.subjectId ?? slot?.subjectId ?? null, staffId: b.staffId ?? slot?.staffId ?? null, startTime, endTime, room: b.room?.trim() || slot?.room, note: b.note?.trim()?.slice(0, 200), createdBy: c.user!.name, createdAt: now() };
  db.overrides.push(o);
  const label = { CANCEL: 'cancelled', EXTRA: 'extra class added', RESCHEDULE: `rescheduled to ${startTime}-${endTime}`, SUBSTITUTE: `substitute ${db.staff.find((x) => x.id === o.staffId)?.name}` }[b.type as 'CANCEL'];
  audit(c, b.type, 'ClassSession', o.id, `${className(classId)} on ${b.date}: ${label}${o.note ? ` (${o.note})` : ''}`);
  return sessionsFor(c.iid, b.date, b.date).find((s) => s.overrideId === o.id) ?? {};
});
route('DELETE', '/sessions/overrides/:id', P.ACADEMIC_MANAGE, (c) => { const o = db.overrides.find((x) => x.id === c.params.id && x.iid === c.iid); if (!o) throw notFound('Change'); if (o.type === 'EXTRA' && db.sessionLogs.some((l) => l.key === `x_${o.id}`)) throw new HttpErr(409, 'Attendance was already taken for this extra class'); db.overrides = db.overrides.filter((x) => x !== o); audit(c, 'UNDO', 'ClassSession', o.id, `Undo ${o.type.toLowerCase()} for ${className(o.classId)} on ${o.date}`); return {}; });
route('GET', '/sessions/:key/attendance', undefined, (c) => {
  const s = findSession(c, c.params.key!); const me = publicUser(c.user!);
  if (!me.permissions.includes(P.STUDENT_ATTENDANCE) && s.staffId !== me.staffId) throw new HttpErr(403, 'You can only take attendance for your own classes');
  const rows = tenant(db.students, c).filter((x) => x.status === 'ACTIVE' && x.classId === s.classId && (!s.sectionId || x.sectionId === s.sectionId)).sort((a, b) => Number(a.rollNo ?? 999) - Number(b.rollNo ?? 999))
    .map((x) => ({ studentId: x.id, name: studentName(x), admissionNo: x.admissionNo, rollNo: x.rollNo, status: db.sessionAttendance.find((a) => a.iid === c.iid && a.key === s.key && a.studentId === x.id)?.status ?? null }));
  return { session: s, rows };
});
route('PUT', '/sessions/:key/attendance', undefined, (c) => {
  const s = findSession(c, c.params.key!); const me = publicUser(c.user!);
  if (!me.permissions.includes(P.STUDENT_ATTENDANCE) && s.staffId !== me.staffId) throw new HttpErr(403, 'You can only take attendance for your own classes');
  if (s.status === 'CANCELLED') throw new HttpErr(409, 'This class is cancelled');
  if (s.date > today()) throw bad('Attendance can only be taken on or after the class date');
  if (mins(c.body.startedAt) === null) throw bad('Class start time is required (HH:mm)');
  let present = 0; let total = 0;
  for (const r of c.body.rows ?? []) {
    const st = find(db.students, r.studentId, c, 'Student');
    const idx = db.sessionAttendance.findIndex((a) => a.iid === c.iid && a.key === s.key && a.studentId === st.id);
    if (!r.status) { if (idx >= 0) db.sessionAttendance.splice(idx, 1); continue; }
    if (!['PRESENT', 'ABSENT', 'LATE', 'LEAVE'].includes(r.status)) throw bad('Invalid status');
    total++; if (r.status === 'PRESENT' || r.status === 'LATE') present++;
    if (idx >= 0) db.sessionAttendance[idx]!.status = r.status; else db.sessionAttendance.push({ iid: c.iid, key: s.key, date: s.date, studentId: st.id, status: r.status });
    // Fill the daily register if nobody marked it yet (present in any class = present that day).
    const daily = db.studentAttendance.find((a) => a.iid === c.iid && a.studentId === st.id && a.date === s.date);
    if (!daily) db.studentAttendance.push({ iid: c.iid, classId: st.classId, studentId: st.id, date: s.date, status: r.status });
    else if (daily.status === 'ABSENT' && r.status !== 'ABSENT') daily.status = r.status;
  }
  const lateMinutes = Math.max(0, mins(c.body.startedAt)! - mins(s.startTime)! - (instOf(c).settings.defaultShift?.graceMinutes ?? 5));
  db.sessionLogs = db.sessionLogs.filter((l) => !(l.iid === c.iid && l.key === s.key));
  db.sessionLogs.push({ iid: c.iid, key: s.key, date: s.date, startedAt: c.body.startedAt, by: c.user!.name, lateMinutes, present, total, savedAt: now() });
  audit(c, 'UPDATE', 'SessionAttendance', s.key, `${s.className} ${s.subjectName ?? ''} on ${s.date} ${s.startTime}: ${present}/${total} present${lateMinutes ? `, started ${lateMinutes} min late` : ''}`);
  return { present, total, lateMinutes };
});

// ------------------------------------------------------------------ attendance correction requests
route('POST', '/me/attendance-requests', P.SELF_SERVICE, (c) => {
  const s = myStaff(c); const b = c.body;
  if (!b.date || b.date > today()) throw bad('Corrections are only for today or past dates');
  if (b.date < toISODate(new Date(Date.now() - 31 * 86_400_000))) throw bad('Corrections can be requested for the last 30 days only');
  if (!['PRESENT', 'LATE', 'HALF_DAY'].includes(b.requestedStatus)) throw bad('Choose Present, Late or Half day');
  if ((b.checkIn && mins(b.checkIn) === null) || (b.checkOut && mins(b.checkOut) === null)) throw bad('Times must be HH:mm');
  if (!b.reason?.trim()) throw bad('Reason is required', { reason: 'Required' });
  if (tenant(db.attendanceRequests, c).some((r) => r.staffId === s.id && r.date === b.date && r.status === 'PENDING')) throw bad('You already have a pending request for this date');
  const r = { id: uid('arq'), iid: c.iid, staffId: s.id, staffName: s.name, date: b.date, requestedStatus: b.requestedStatus, checkIn: b.checkIn || null, checkOut: b.checkOut || null, reason: b.reason.trim().slice(0, 300), status: 'PENDING' as const, appliedAt: now() };
  db.attendanceRequests.push(r); audit(c, 'APPLY', 'AttendanceRequest', r.id, `${s.name} requested ${b.requestedStatus.toLowerCase()} for ${b.date}`); return r;
});
route('POST', '/me/attendance-requests/:id/cancel', P.SELF_SERVICE, (c) => { const s = myStaff(c); const r = find(db.attendanceRequests, c.params.id!, c, 'Request'); if (r.staffId !== s.id) throw new HttpErr(403, 'Not your request'); if (r.status !== 'PENDING') throw new HttpErr(409, 'Only pending requests can be cancelled'); r.status = 'CANCELLED'; return r; });
route('GET', '/attendance-requests', P.STAFF_ATTENDANCE, (c) => tenant(db.attendanceRequests, c).filter((r) => !c.query.status || r.status === c.query.status).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)));
route('POST', '/attendance-requests/:id/decision', P.STAFF_ATTENDANCE, (c) => {
  const r = find(db.attendanceRequests, c.params.id!, c, 'Request');
  if (r.status !== 'PENDING') throw new HttpErr(409, 'Already decided');
  r.status = c.body.status === 'APPROVED' ? 'APPROVED' : 'REJECTED'; r.decidedBy = c.user!.name; r.decidedAt = now(); r.decisionNote = c.body.note;
  if (r.status === 'APPROVED') {
    db.staffAttendance = db.staffAttendance.filter((a) => !(a.iid === c.iid && a.staffId === r.staffId && a.date === r.date));
    db.staffAttendance.push({ iid: c.iid, staffId: r.staffId, date: r.date, status: r.requestedStatus, checkIn: r.checkIn, checkOut: r.checkOut, source: 'REQUEST', note: `Correction: ${r.reason}`, markedBy: c.user!.name, markedAt: now() });
  }
  audit(c, r.status === 'APPROVED' ? 'APPROVE' : 'REJECT', 'AttendanceRequest', r.id, `Attendance correction for ${r.staffName} on ${r.date} ${r.status.toLowerCase()}`); return r;
});

// ------------------------------------------------------------------ track sheet (any range within the retention period)
route('GET', '/attendance/track-sheet', undefined, (c) => {
  const { type, from, to, classId } = c.query; const me = publicUser(c.user!); const inst = instOf(c);
  if (type === 'STAFF' && !me.permissions.includes(P.STAFF_ATTENDANCE)) throw new HttpErr(403, 'Not allowed');
  if (type === 'STUDENT' && !me.permissions.includes(P.STUDENT_ATTENDANCE)) throw new HttpErr(403, 'Not allowed');
  if (type === 'STUDENT' && !inst.subscription.modules.includes('STUDENTS')) throw new HttpErr(403, 'Not in plan');
  if (type === 'STAFF' && !inst.subscription.modules.includes('STAFF')) throw new HttpErr(403, 'Not in plan');
  if (!from || !to || to < from) throw bad('Choose a valid date range');
  const months = inst.settings.attendanceRetentionMonths ?? 6;
  const cut = new Date(); cut.setMonth(cut.getMonth() - months); const earliest = toISODate(cut);
  if (from < earliest) throw bad(`Attendance is kept for ${months} months. Choose a date on or after ${earliest}.`);
  if ((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000 > 186) throw bad('Maximum range is 6 months');
  const dates: string[] = []; for (let d = pd(from); toISODate(d) <= to; d.setDate(d.getDate() + 1)) dates.push(toISODate(d));
  const holidays: Record<string, string> = {}; tenant(db.holidays, c).filter((h) => h.type === 'HOLIDAY' && h.date >= from && h.date <= to).forEach((h) => (holidays[h.date] = h.name));
  const off = (d: string) => !isWorkingDay(d, inst.settings.weeklyOff) || !!holidays[d];
  let rows: any[];
  if (type === 'STAFF') {
    rows = tenant(db.staff, c).filter((s) => s.status === 'ACTIVE').map((s) => {
      const days: Record<string, string | null> = {}; const totals: Record<string, number> = { PRESENT: 0, LATE: 0, HALF_DAY: 0, ABSENT: 0, LEAVE: 0, HOLIDAY: 0, UNMARKED: 0 };
      for (const d of dates) {
        const r = db.staffAttendance.find((a) => a.iid === c.iid && a.staffId === s.id && a.date === d);
        days[d] = r?.status ?? (off(d) ? 'OFF' : null);
        if (r) totals[r.status] = (totals[r.status] ?? 0) + 1; else if (!off(d) && d <= today()) totals.UNMARKED!++;
      }
      const worked = totals.PRESENT! + totals.LATE! + totals.HALF_DAY! * 0.5 + totals.LEAVE!; const base = worked + totals.ABSENT! + totals.HALF_DAY! * 0.5 + totals.UNMARKED!;
      return { id: s.id, name: s.name, sub: `${s.employeeCode} · ${s.designation}`, days, totals, percent: base ? Math.round((worked / base) * 100) : 0 };
    });
  } else {
    find(db.classes, classId, c, 'Class');
    rows = tenant(db.students, c).filter((s) => s.status === 'ACTIVE' && s.classId === classId).map((s) => {
      const days: Record<string, string | null> = {}; const totals: Record<string, number> = { PRESENT: 0, LATE: 0, ABSENT: 0, LEAVE: 0 };
      for (const d of dates) { const r = db.studentAttendance.find((a) => a.iid === c.iid && a.studentId === s.id && a.date === d); days[d] = r?.status ?? (off(d) ? 'OFF' : null); if (r) totals[r.status] = (totals[r.status] ?? 0) + 1; }
      const marked = totals.PRESENT! + totals.LATE! + totals.ABSENT! + totals.LEAVE!;
      return { id: s.id, name: studentName(s), sub: s.admissionNo, days, totals, percent: marked ? Math.round(((totals.PRESENT! + totals.LATE!) / marked) * 100) : 0 };
    });
  }
  return { type, from, to, dates, holidays, rows, retentionMonths: months, earliestAllowed: earliest };
});

// ------------------------------------------------------------------ app owner (platform) console
const findInst = (id: string) => { const i = db.institutions.find((x) => x.id === id); if (!i) throw notFound('Institution'); return i; };
const subEvent = (c: Ctx, institutionId: string, type: any, description: string, extra: Record<string, unknown> = {}) => db.subEvents.unshift({ id: uid('sev'), institutionId, at: now(), type, description, by: c.user!.name, ...extra });
const addMonths = (from: string, months: number) => { const d = new Date(from > today() ? from : today()); d.setMonth(d.getMonth() + months); return toISODate(d); };
route('GET', '/platform/dashboard', P.PLATFORM_VIEW, () => {
  const views = db.institutions.map((i) => instView(i));
  const soon = toISODate(new Date(Date.now() + 15 * 86_400_000));
  const signups: { month: string; count: number }[] = [];
  for (let k = 5; k >= 0; k--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - k); const key = toISODate(d).slice(0, 7); signups.push({ month: d.toLocaleString('en-IN', { month: 'short' }), count: db.institutions.filter((i) => i.createdAt.slice(0, 7) === key).length }); }
  return {
    totals: { institutions: views.length, active: views.filter((v) => v.subscription.status === 'ACTIVE').length, trial: views.filter((v) => v.subscription.status === 'TRIAL').length, expired: views.filter((v) => v.subscription.status === 'EXPIRED').length, suspended: views.filter((v) => v.subscription.status === 'SUSPENDED').length, expiringSoon: views.filter((v) => ['ACTIVE', 'TRIAL'].includes(v.subscription.status) && v.subscription.validUntil <= soon).length, students: db.students.length, staff: db.staff.length },
    estimatedMrr: r2(views.filter((v) => v.subscription.status === 'ACTIVE').reduce((s, v) => s + (db.plans.find((p) => p.id === v.subscription.planId)?.monthlyPrice ?? 0), 0)),
    moduleAdoption: MODULES.map((m) => ({ module: m, count: views.filter((v) => v.subscription.modules.includes(m)).length })),
    recentSignups: [...views].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5),
    expiring: views.filter((v) => v.subscription.status !== 'SUSPENDED' && v.subscription.validUntil <= soon).sort((a, b) => a.subscription.validUntil.localeCompare(b.subscription.validUntil)),
    monthlySignups: signups,
  };
});
route('GET', '/platform/institutions', P.PLATFORM_VIEW, (c) => {
  const q = String(c.query.q ?? '').toLowerCase();
  return db.institutions.map((i) => instView(i, true)).filter((i) => (!c.query.status || i.subscription.status === c.query.status) && (!c.query.module || i.subscription.modules.includes(c.query.module)) && (!q || `${i.name} ${i.slug} ${i.email} ${i.city ?? ''}`.toLowerCase().includes(q))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
});
route('GET', '/platform/institutions/:id', P.PLATFORM_VIEW, (c) => instView(findInst(c.params.id!), true));
route('POST', '/platform/institutions', P.PLATFORM_ADMIN, (c) => {
  const b = c.body; const e: Record<string, string> = {};
  if (!b.name?.trim()) e.name = 'Required'; if (!/^\S+@\S+\.\S+$/.test(b.ownerEmail ?? '')) e.ownerEmail = 'Valid email required'; if (!b.ownerName?.trim()) e.ownerName = 'Required';
  if (b.ownerPhone && !/^[6-9]\d{9}$/.test(b.ownerPhone)) e.ownerPhone = '10-digit mobile';
  if (Object.keys(e).length) throw bad('Please fix the highlighted fields', e);
  const id = createInstitution({ name: b.name.trim(), type: b.type ?? 'TUITION', email: b.ownerEmail, phone: b.ownerPhone ?? '', city: b.city ?? '', planId: b.planId, trialDays: Number(b.trialDays) });
  const u: MockUser = { id: uid('u'), iid: id, name: b.ownerName.trim(), email: b.ownerEmail.toLowerCase(), roles: ['INSTITUTION_ADMIN', 'TEACHER'], permissions: [], status: 'INVITED', password: crypto.randomUUID(), failed: 0, phone: b.ownerPhone };
  db.users.push(u);
  db.staff.push({ id: uid('stf'), iid: id, employeeCode: 'EMP001', name: u.name, gender: 'OTHER', phone: b.ownerPhone ?? '', email: u.email, staffType: 'TEACHING', designation: 'Owner', status: 'ACTIVE', loginStatus: 'INVITED', assignments: [], salary: { basic: 0, allowances: [], deductions: [] }, leaveBalance: { CASUAL: 0, SICK: 0, EARNED: 0, UNPAID: 0 } });
  nextSeq(db, `emp_${id}`);
  subEvent(c, id, 'NOTE', `Institution created by ${c.user!.name}; owner invite sent to ${u.email}`);
  return { institution: instView(findInst(id), true), inviteLink: inviteLink(u) };
});
route('PUT', '/platform/institutions/:id', P.PLATFORM_ADMIN, (c) => { const i = findInst(c.params.id!); const { name, type, email, phone, address, city, state, pincode } = c.body; Object.assign(i, { name, type, email, phone, address, city, state, pincode }); subEvent(c, i.id, 'NOTE', 'Institution profile edited by app owner'); return instView(i, true); });
route('PATCH', '/platform/institutions/:id/status', P.PLATFORM_ADMIN, (c) => {
  const i = findInst(c.params.id!);
  if (!['ACTIVE', 'SUSPENDED'].includes(c.body.status)) throw bad('Invalid status');
  if (!c.body.reason?.trim()) throw bad('Reason is required');
  i.status = c.body.status;
  subEvent(c, i.id, c.body.status === 'ACTIVE' ? 'ACTIVATED' : 'SUSPENDED', `${c.body.status === 'ACTIVE' ? 'Activated' : 'Deactivated'}: ${c.body.reason}`);
  if (c.body.status === 'SUSPENDED') for (const [t, uidv] of tokens) { const u = db.users.find((x) => x.id === uidv); if (u?.iid === i.id) tokens.delete(t); } // force logout
  return instView(i, true);
});
route('PUT', '/platform/institutions/:id/subscription', P.PLATFORM_ADMIN, (c) => {
  const i = findInst(c.params.id!); const b = c.body;
  const mods = withDependencies((b.modules ?? []).filter((m: Module) => (MODULES as readonly string[]).includes(m)));
  if (!mods.length) throw bad('Select at least one module');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.validUntil ?? '')) throw bad('Valid until date is required');
  const plan = db.plans.find((p) => p.id === b.planId);
  const before = i.subscription;
  i.subscription = { ...before, planId: plan?.id ?? null, planName: plan ? (JSON.stringify([...plan.modules].sort()) === JSON.stringify([...mods].sort()) ? plan.name : `${plan.name} (custom)`) : 'Custom', modules: mods, validUntil: b.validUntil, isTrial: !!b.isTrial, maxStudents: b.maxStudents || null, maxStaff: b.maxStaff || null, notes: b.notes ?? '' };
  const changes: string[] = [];
  if (before.planName !== i.subscription.planName) changes.push(`plan ${before.planName} -> ${i.subscription.planName}`);
  if (JSON.stringify(before.modules) !== JSON.stringify(mods)) changes.push(`modules: ${mods.join(', ')}`);
  if (before.validUntil !== b.validUntil) changes.push(`valid until ${b.validUntil}`);
  if (before.isTrial !== !!b.isTrial) changes.push(b.isTrial ? 'marked as trial' : 'marked as paid');
  subEvent(c, i.id, before.planName !== i.subscription.planName ? 'PLAN_CHANGED' : 'MODULES_CHANGED', changes.join('; ') || 'Subscription saved', { validUntil: b.validUntil });
  return { ...i.subscription, status: subStatus(i) };
});
route('POST', '/platform/institutions/:id/free-period', P.PLATFORM_SUPPORT, (c) => {
  const i = findInst(c.params.id!); const months = Number(c.body.months);
  if (!(months >= 1 && months <= 36)) throw bad('Months must be between 1 and 36');
  i.subscription.validUntil = addMonths(i.subscription.validUntil, months);
  subEvent(c, i.id, 'FREE_PERIOD', `${months} month(s) free${c.body.note ? `: ${c.body.note}` : ''}`, { months, validUntil: i.subscription.validUntil });
  return instView(i, true);
});
route('POST', '/platform/institutions/:id/subscription-payment', P.PLATFORM_BILLING, (c) => {
  const i = findInst(c.params.id!); const b = c.body;
  if (!(Number(b.amount) >= 0) || !(Number(b.months) >= 1)) throw bad('Enter amount and months');
  i.subscription.validUntil = addMonths(i.subscription.validUntil, Number(b.months)); i.subscription.isTrial = false;
  if (i.status === 'SUSPENDED') i.status = 'ACTIVE';
  subEvent(c, i.id, 'PAYMENT_RECEIVED', `Payment received via ${String(b.mode).replace('_', ' ').toLowerCase()}${b.reference ? ` (ref ${b.reference})` : ''}${b.note ? `: ${b.note}` : ''}`, { amount: r2(Number(b.amount)), months: Number(b.months), validUntil: i.subscription.validUntil });
  return instView(i, true);
});
route('GET', '/platform/institutions/:id/history', P.PLATFORM_VIEW, (c) => db.subEvents.filter((e) => e.institutionId === c.params.id).sort((a, b) => b.at.localeCompare(a.at)));
route('POST', '/platform/institutions/:id/reset-owner-password', P.PLATFORM_ADMIN, (c) => {
  const i = findInst(c.params.id!); const u = db.users.find((x) => x.iid === i.id && x.roles.includes('INSTITUTION_ADMIN'));
  if (!u) throw notFound('Owner account');
  subEvent(c, i.id, 'NOTE', `Password link created for ${u.email}`);
  return { link: inviteLink(u), message: `Link created for ${u.email}` };
});
// The company gets account data only - never the institution's students, staff or payments.
route('GET', '/platform/institutions/:id/export', P.PLATFORM_ADMIN, (c) => {
  const i = findInst(c.params.id!);
  return { exportedAt: now(), note: 'Account data only. Client data (students, staff, payments) is encrypted and is not visible to SR Software Technologies.', institution: instView(i, true), subscriptionHistory: db.subEvents.filter((e) => e.institutionId === i.id) };
});
const validatePlan = (b: any) => { if (!b.name?.trim()) throw bad('Plan name is required', { name: 'Required' }); if (!(b.modules?.length)) throw bad('Select at least one module'); };
route('GET', '/platform/plans', P.PLATFORM_VIEW, () => db.plans.map((p) => ({ ...p, institutionCount: db.institutions.filter((i) => i.subscription.planId === p.id).length })));
route('POST', '/platform/plans', P.PLATFORM_ADMIN, (c) => { validatePlan(c.body); const p = { ...c.body, id: uid('plan'), name: c.body.name.trim(), modules: withDependencies(c.body.modules) }; if (p.isDefault) db.plans.forEach((x) => (x.isDefault = false)); db.plans.push(p); return p; });
route('PUT', '/platform/plans/:id', P.PLATFORM_ADMIN, (c) => { validatePlan(c.body); const p = db.plans.find((x) => x.id === c.params.id); if (!p) throw notFound('Plan'); if (c.body.isDefault) db.plans.forEach((x) => (x.isDefault = false)); Object.assign(p, { ...c.body, id: p.id, modules: withDependencies(c.body.modules) }); return p; });
route('DELETE', '/platform/plans/:id', P.PLATFORM_ADMIN, (c) => { if (db.institutions.some((i) => i.subscription.planId === c.params.id)) throw new HttpErr(409, 'Institutions are using this plan. Deactivate it instead.'); db.plans = db.plans.filter((p) => p.id !== c.params.id); return {}; });
route('GET', '/platform/settings', P.PLATFORM_VIEW, () => db.platform);
route('PUT', '/platform/settings', P.PLATFORM_ADMIN, (c) => {
  if (c.body.gstPercent !== undefined && !(Number(c.body.gstPercent) >= 0 && Number(c.body.gstPercent) <= 28)) throw bad('GST must be 0 - 28%');
  const b = c.body;
  if (!b.companyName?.trim()) throw bad('Company name is required');
  if (!(Number(b.defaultTrialDays) >= 0 && Number(b.defaultTrialDays) <= 365)) throw bad('Trial days must be 0-365');
  db.platform = { ...db.platform, ...b, defaultTrialDays: Number(b.defaultTrialDays), expiryGraceDays: Number(b.expiryGraceDays ?? 0) };
  return db.platform;
});
route('POST', '/platform/logo', P.PLATFORM_ADMIN, async (c) => ({ url: await fileToDataUrl(c.body) }));


// ------------------------------------------------------------------ company team (super admins only)
const COMPANY_ROLE_LIST: Role[] = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'COMPANY_SUPPORT', 'COMPANY_ACCOUNTS'];
const teamView = (u: MockUser) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, roles: u.roles, status: u.status, lastLoginAt: u.lastLoginAt });
const teamMember = (id: string) => { const u = db.users.find((x) => x.id === id && x.iid === null); if (!u) throw notFound('Team member'); return u; };
const otherSuperAdmins = (id: string) => db.users.filter((x) => x.iid === null && x.id !== id && x.status === 'ACTIVE' && x.roles.includes('SUPER_ADMIN')).length;
route('GET', '/platform/team', P.PLATFORM_TEAM, () => db.users.filter((u) => u.iid === null).map(teamView));
route('POST', '/platform/team', P.PLATFORM_TEAM, (c) => {
  const b = c.body; const email = String(b.email ?? '').toLowerCase().trim(); const e: Record<string, string> = {};
  if (String(b.name ?? '').trim().length < 2) e.name = 'Required';
  if (!/^\S+@\S+\.\S+$/.test(email)) e.email = 'Valid email required';
  if (!/^[6-9]\d{9}$/.test(String(b.phone ?? '').replace(/\D/g, '').slice(-10))) e.phone = 'Valid mobile required';
  if (!COMPANY_ROLE_LIST.includes(b.role)) e.role = 'Choose a role';
  if (Object.keys(e).length) throw bad('Please fix the highlighted fields', e);
  if (db.users.some((u) => u.iid === null && u.email === email)) throw bad('A team member with this email already exists', { email: 'Already added' });
  const u: MockUser = { id: uid('u'), iid: null, name: String(b.name).trim(), email, roles: [b.role], permissions: [], status: 'INVITED', password: crypto.randomUUID(), failed: 0, phone: String(b.phone).replace(/\D/g, '').slice(-10) };
  db.users.push(u);
  audit(c, 'CREATE', 'TeamMember', u.id, `Added ${u.name} as ${b.role}`);
  return { member: teamView(u), inviteLink: inviteLink(u), message: `Share this link with ${u.name}.` };
});
route('PUT', '/platform/team/:id', P.PLATFORM_TEAM, (c) => {
  const u = teamMember(c.params.id!); const b = c.body;
  const role = b.role ?? u.roles[0]; if (!COMPANY_ROLE_LIST.includes(role)) throw bad('Choose a role');
  let status = b.status ?? u.status; if (u.status === 'INVITED' && status === 'ACTIVE') status = 'INVITED';
  if (u.id === c.user!.id && (role !== u.roles[0] || status !== u.status)) throw bad('You cannot change your own role or status. Ask another super admin.');
  if (u.roles.includes('SUPER_ADMIN') && (role !== 'SUPER_ADMIN' || status === 'DISABLED') && otherSuperAdmins(u.id) === 0) throw bad('There must be at least one active super admin');
  if (b.name?.trim()) u.name = String(b.name).trim();
  if (b.phone) u.phone = String(b.phone).replace(/\D/g, '').slice(-10);
  u.roles = [role]; u.status = status;
  for (const [t, id] of tokens) if (id === u.id) tokens.delete(t); // signed out at once
  audit(c, 'UPDATE', 'TeamMember', u.id, `${u.name}: role ${role}, status ${status}`);
  return teamView(u);
});
route('DELETE', '/platform/team/:id', P.PLATFORM_TEAM, (c) => {
  const u = teamMember(c.params.id!);
  if (u.id === c.user!.id) throw bad('You cannot remove yourself');
  if (u.roles.includes('SUPER_ADMIN') && otherSuperAdmins(u.id) === 0) throw bad('There must be at least one active super admin');
  db.users = db.users.filter((x) => x !== u);
  for (const [t, id] of tokens) if (id === u.id) tokens.delete(t);
  audit(c, 'DELETE', 'TeamMember', u.id, `Removed ${u.name}`);
  return {};
});
route('POST', '/platform/team/:id/link', P.PLATFORM_TEAM, (c) => { const u = teamMember(c.params.id!); return { link: inviteLink(u), message: `Link created for ${u.email}` }; });

// ------------------------------------------------------------------ plumbing
/** Which module an API path belongs to (the real backend does this with annotations on controllers). */


// ------------------------------------------------------------------ company website + offers (public)
const HEX = /^#[0-9a-fA-F]{6}$/;
const offerLive = (o: any) => o.active && (!o.validUntil || o.validUntil >= today());
function findOffer(code: string, planId?: string) {
  const o = db.site.offers.find((x) => x.code.toUpperCase() === code.trim().toUpperCase());
  if (!o || !offerLive(o)) return null;
  if (planId && o.planIds.length && !o.planIds.includes(planId)) return null;
  return o;
}
const publicPlans = () => db.plans.filter((p) => p.isActive).sort((a, b) => a.monthlyPrice - b.monthlyPrice).map(({ id, name, description, modules, monthlyPrice, yearlyPrice, maxStudents, maxStaff, trialDays, isDefault }) => ({ id, name, description, modules, monthlyPrice, yearlyPrice, maxStudents, maxStaff, trialDays: db.platform.defaultTrialDays || trialDays, isDefault }));
route('GET', '/public/site', null, () => {
  const { payment: _p, ...site } = db.site; void _p;
  return {
    site: { ...site, services: site.services.filter((x) => x.active), features: site.features.filter((x) => x.active), offers: site.offers.filter(offerLive) },
    company: { name: db.platform.companyName, address: db.platform.address, email: db.platform.supportEmail, phone: db.platform.supportPhone, logoUrl: db.platform.logoUrl },
    plans: publicPlans(), trialDays: db.platform.defaultTrialDays,
  };
});
route('GET', '/public/offers/:code', null, ({ params, query }) => {
  const o = findOffer(params.code!, query.planId);
  if (!o) throw bad('This offer code is not valid or has expired');
  return { code: o.code, title: o.title, discountPercent: o.discountPercent, extraFreeDays: o.extraFreeDays, validUntil: o.validUntil };
});

// ------------------------------------------------------------------ website editor (app owner)
function cleanSite(b: any) {
  const str = (v: any, max: number, name: string, req = false) => { const t = String(v ?? '').trim(); if (req && !t) throw bad(`${name} is required`); if (t.length > max) throw bad(`${name}: maximum ${max} characters`); return t; };
  for (const [k, v] of Object.entries(b.theme ?? {})) if (!HEX.test(String(v))) throw bad(`Colour "${k}" must be like #4F46E5`, { [`theme.${k}`]: 'Invalid colour' });
  const items = (list: any[], name: string) => { if (!Array.isArray(list) || list.length > 24) throw bad(`${name}: up to 24 items`); return list.map((x, i) => ({ id: x.id || uid(name.slice(0, 3).toLowerCase()), icon: x.icon || 'sparkles', title: str(x.title, 80, `${name} ${i + 1} title`, true), description: str(x.description, 300, `${name} ${i + 1} description`), badge: str(x.badge, 20, 'Badge') || undefined, price: str(x.price, 40, 'Price') || undefined, active: x.active !== false })); };
  const codes = new Set<string>();
  const offers = (b.offers ?? []).map((o: any, i: number) => {
    const code = str(o.code, 20, `Offer ${i + 1} code`, true).toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw bad(`Offer ${i + 1}: code must be 3-20 letters/digits`, { [`offers.${i}.code`]: 'Invalid' });
    if (codes.has(code)) throw bad(`Offer code ${code} is used twice`); codes.add(code);
    const pct = Number(o.discountPercent ?? 0); const days = Number(o.extraFreeDays ?? 0);
    if (!(pct >= 0 && pct <= 90)) throw bad(`Offer ${code}: discount must be 0 - 90%`);
    if (!(days >= 0 && days <= 365) || !Number.isInteger(days)) throw bad(`Offer ${code}: extra free days must be 0 - 365`);
    if (!pct && !days) throw bad(`Offer ${code}: give a discount or extra free days`);
    if (o.validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(o.validUntil)) throw bad(`Offer ${code}: invalid date`);
    return { id: o.id || uid('off'), title: str(o.title, 80, `Offer ${code} title`, true), description: str(o.description, 300, 'Offer description'), code, discountPercent: pct, extraFreeDays: days, validUntil: o.validUntil || null, active: o.active !== false, highlight: !!o.highlight, planIds: (o.planIds ?? []).filter((id: string) => db.plans.some((p) => p.id === id)) };
  });
  const p = b.payment ?? {};
  if (p.upiId && !/^[\w.-]{2,64}@[a-zA-Z][\w.-]{1,63}$/.test(p.upiId)) throw bad('UPI ID looks wrong (example: name@okhdfcbank)', { 'payment.upiId': 'Invalid UPI ID' });
  if (p.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(p.ifsc).toUpperCase()) && !/^X+0X+$/.test(p.ifsc)) throw bad('IFSC looks wrong (example: HDFC0001234)', { 'payment.ifsc': 'Invalid IFSC' });
  return {
    theme: { ...db.site.theme, ...b.theme },
    announcement: { active: !!b.announcement?.active, text: str(b.announcement?.text, 200, 'Announcement') },
    hero: { badge: str(b.hero?.badge, 80, 'Hero badge'), title: str(b.hero?.title, 120, 'Hero title', true), highlight: str(b.hero?.highlight, 60, 'Highlighted words'), subtitle: str(b.hero?.subtitle, 400, 'Hero subtitle'), primaryCta: str(b.hero?.primaryCta, 30, 'Main button', true), secondaryCta: str(b.hero?.secondaryCta, 30, 'Second button'), stats: (b.hero?.stats ?? []).slice(0, 4).map((x: any) => ({ value: str(x.value, 20, 'Stat value'), label: str(x.label, 40, 'Stat label') })).filter((x: any) => x.value) },
    about: { title: str(b.about?.title, 100, 'About title'), body: str(b.about?.body, 1200, 'About text'), points: (b.about?.points ?? []).slice(0, 8).map((x: any) => str(x, 120, 'About point')).filter(Boolean) },
    servicesTitle: str(b.servicesTitle, 80, 'Services title'), servicesSubtitle: str(b.servicesSubtitle, 200, 'Services subtitle'), services: items(b.services ?? [], 'Service'),
    featuresTitle: str(b.featuresTitle, 80, 'Features title'), featuresSubtitle: str(b.featuresSubtitle, 200, 'Features subtitle'), features: items(b.features ?? [], 'Feature'),
    pricingTitle: str(b.pricingTitle, 80, 'Pricing title'), pricingSubtitle: str(b.pricingSubtitle, 200, 'Pricing subtitle'),
    offers,
    faqs: (b.faqs ?? []).slice(0, 30).map((f: any, i: number) => ({ id: f.id || uid('faq'), q: str(f.q, 200, `Question ${i + 1}`, true), a: str(f.a, 800, `Answer ${i + 1}`, true) })),
    contact: { phone: str(b.contact?.phone, 20, 'Phone'), whatsapp: str(b.contact?.whatsapp, 15, 'WhatsApp').replace(/[^\d+]/g, ''), email: str(b.contact?.email, 120, 'Email'), address: str(b.contact?.address, 200, 'Address'), hours: str(b.contact?.hours, 80, 'Hours') },
    sections: { services: b.sections?.services !== false, features: b.sections?.features !== false, pricing: b.sections?.pricing !== false, offers: b.sections?.offers !== false, faq: b.sections?.faq !== false, contact: b.sections?.contact !== false },
    payment: { upiId: str(p.upiId, 64, 'UPI ID'), payeeName: str(p.payeeName, 80, 'Payee name'), bankName: str(p.bankName, 80, 'Bank name'), accountName: str(p.accountName, 80, 'Account name'), accountNumber: str(p.accountNumber, 30, 'Account number'), ifsc: str(p.ifsc, 11, 'IFSC').toUpperCase(), instructions: str(p.instructions, 500, 'Payment instructions') },
  };
}
route('GET', '/platform/site', P.PLATFORM_ADMIN, () => db.site);
route('PUT', '/platform/site', P.PLATFORM_ADMIN, (c) => {
  db.site = { ...cleanSite(c.body), updatedAt: now(), updatedBy: c.user!.name } as any;
  audit(c, 'UPDATE', 'Website', 'site', 'Company website updated');
  return db.site;
});

// ------------------------------------------------------------------ subscription billing: the institution pays the app owner
const gstPct = () => Number(db.platform.gstPercent ?? 0);
function quote(b: any) {
  const plan = db.plans.find((p) => p.id === b.planId && p.isActive);
  if (!plan) throw bad('Choose a plan', { planId: 'Required' });
  const cycle = b.cycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const periods = Math.round(Number(b.periods ?? 1));
  if (!(periods >= 1 && periods <= (cycle === 'YEARLY' ? 3 : 12))) throw bad(cycle === 'YEARLY' ? 'Choose 1 - 3 years' : 'Choose 1 - 12 months');
  const offer = b.offerCode ? findOffer(String(b.offerCode), plan.id) : null;
  if (b.offerCode && !offer) throw bad('This offer code is not valid for this plan or has expired', { offerCode: 'Invalid code' });
  const baseAmount = r2((cycle === 'YEARLY' ? plan.yearlyPrice : plan.monthlyPrice) * periods);
  const discountPercent = offer?.discountPercent ?? 0;
  const discount = r2((baseAmount * discountPercent) / 100);
  const gst = r2(((baseAmount - discount) * gstPct()) / 100);
  return { planId: plan.id, planName: plan.name, cycle, periods, months: cycle === 'YEARLY' ? periods * 12 : periods, baseAmount, discountPercent, discount, gst, total: Math.round(baseAmount - discount + gst), offerCode: offer?.code, offerTitle: offer?.title } as const;
}
const billView = (r: any) => { const i = db.institutions.find((x) => x.id === r.institutionId); return { ...r, institutionName: i?.name, institutionSlug: i?.slug }; };
route('GET', '/billing', P.INSTITUTION_MANAGE, (c) => ({
  payment: db.site.payment, plans: publicPlans(), offers: db.site.offers.filter((o) => offerLive(o) && o.discountPercent > 0),
  requests: db.billing.filter((r) => r.institutionId === c.iid).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
  gstPercent: gstPct(), companyName: db.platform.companyName, supportPhone: db.platform.supportPhone, supportEmail: db.platform.supportEmail,
}));
route('POST', '/billing/quote', P.INSTITUTION_MANAGE, (c) => quote(c.body));
route('POST', '/billing/requests', P.INSTITUTION_MANAGE, (c) => {
  const q = quote(c.body); const b = c.body;
  if (db.billing.some((r) => r.institutionId === c.iid && r.status === 'PENDING')) throw bad('You already have a payment waiting for verification. Please wait or cancel it first.');
  const mode = ['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE'].includes(b.mode) ? b.mode : 'UPI';
  const reference = String(b.reference ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,30}$/.test(reference)) throw bad('Enter the UTR / transaction ID (6 - 30 letters or digits)', { reference: 'Required' });
  if (db.billing.some((r) => r.reference === reference && r.status !== 'REJECTED')) throw bad('This transaction ID was already submitted', { reference: 'Already used' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.paidOn ?? '') || b.paidOn > today()) throw bad('Enter the payment date (not in the future)', { paidOn: 'Invalid' });
  const payerName = String(b.payerName ?? '').trim();
  if (payerName.length < 2) throw bad('Enter the name of the person who paid', { payerName: 'Required' });
  const r = { ...q, id: uid('bill'), institutionId: c.iid, status: 'PENDING' as const, mode, reference, paidOn: b.paidOn, payerName: payerName.slice(0, 80), note: b.note ? String(b.note).trim().slice(0, 300) : undefined, submittedBy: c.user!.name, submittedAt: now() };
  db.billing.push(r as any);
  db.subEvents.unshift({ id: uid('sev'), institutionId: c.iid, at: now(), type: 'NOTE', description: `Payment of ₹${q.total} submitted for verification (${mode}, ref ${reference}) for ${q.planName}, ${q.months} month(s)`, by: c.user!.name });
  return r;
});
route('POST', '/billing/requests/:id/cancel', P.INSTITUTION_MANAGE, (c) => {
  const r = db.billing.find((x) => x.id === c.params.id && x.institutionId === c.iid);
  if (!r) throw notFound('Payment'); if (r.status !== 'PENDING') throw bad('Only a pending payment can be cancelled');
  db.billing = db.billing.filter((x) => x !== r); return {};
});
route('GET', '/platform/billing', P.PLATFORM_BILLING, (c) => db.billing.filter((r) => !c.query.status || r.status === c.query.status).sort((a, b) => (a.status === 'PENDING' ? 0 : 1) - (b.status === 'PENDING' ? 0 : 1) || b.submittedAt.localeCompare(a.submittedAt)).map(billView));
route('POST', '/platform/billing/:id/approve', P.PLATFORM_BILLING, (c) => {
  const r = db.billing.find((x) => x.id === c.params.id); if (!r) throw notFound('Payment');
  if (r.status !== 'PENDING') throw bad('Already decided');
  const i = findInst(r.institutionId); const plan = db.plans.find((p) => p.id === r.planId);
  if (plan) Object.assign(i.subscription, { planId: plan.id, planName: plan.name, modules: [...plan.modules], maxStudents: plan.maxStudents ?? null, maxStaff: plan.maxStaff ?? null });
  i.subscription.validUntil = addMonths(i.subscription.isTrial ? today() : i.subscription.validUntil, r.months);
  i.subscription.isTrial = false;
  if (i.status === 'SUSPENDED') i.status = 'ACTIVE';
  Object.assign(r, { status: 'APPROVED', decidedBy: c.user!.name, decidedAt: now(), decisionNote: c.body.note ? String(c.body.note).slice(0, 300) : undefined });
  subEvent(c, i.id, 'PAYMENT_RECEIVED', `Payment verified: ${r.mode.replace('_', ' ').toLowerCase()} ref ${r.reference}, ${r.planName} for ${r.months} month(s)${r.offerCode ? `, offer ${r.offerCode}` : ''}`, { amount: r.total, months: r.months, validUntil: i.subscription.validUntil });
  return billView(r);
});
route('POST', '/platform/billing/:id/reject', P.PLATFORM_BILLING, (c) => {
  const r = db.billing.find((x) => x.id === c.params.id); if (!r) throw notFound('Payment');
  if (r.status !== 'PENDING') throw bad('Already decided');
  const note = String(c.body.note ?? '').trim(); if (note.length < 3) throw bad('Give a reason so the institution knows what to fix');
  Object.assign(r, { status: 'REJECTED', decidedBy: c.user!.name, decidedAt: now(), decisionNote: note.slice(0, 300) });
  subEvent(c, r.institutionId, 'NOTE', `Payment ref ${r.reference} rejected: ${note}`);
  return billView(r);
});
route('POST', '/platform/institutions/:id/extend-trial', P.PLATFORM_SUPPORT, (c) => {
  const i = findInst(c.params.id!); const days = Math.round(Number(c.body.days));
  if (!(days >= 1 && days <= 365)) throw bad('Days must be 1 - 365');
  const from = i.subscription.validUntil > today() ? i.subscription.validUntil : today();
  const d = new Date(from); d.setDate(d.getDate() + days);
  const wasPaid = !i.subscription.isTrial && i.subscription.validUntil >= today();
  i.subscription.validUntil = toISODate(d); if (!wasPaid) i.subscription.isTrial = true;
  if (i.status === 'SUSPENDED') i.status = 'ACTIVE';
  subEvent(c, i.id, 'FREE_PERIOD', `${days} free day(s) added${c.body.note ? `: ${String(c.body.note).slice(0, 200)}` : ''}`, { validUntil: i.subscription.validUntil });
  return instView(i, true);
});

// ------------------------------------------------------------------ tests, marks, ratings, performance
const pct1 = (n: number) => Math.round(n * 10) / 10;
const ASM_TYPES = ['UNIT_TEST', 'WEEKLY_TEST', 'MONTHLY_TEST', 'MID_TERM', 'FINAL', 'MOCK', 'ASSIGNMENT', 'OTHER'];
const CRITERIA = ['UNDERSTANDING', 'HOMEWORK', 'PARTICIPATION', 'DISCIPLINE', 'BEHAVIOUR'] as const;
function teacherClassIds(c: Ctx): string[] | null {
  const me = publicUser(c.user!);
  if (me.permissions.includes(P.ACADEMIC_MANAGE)) return null;
  const t = tenant(db.staff, c).find((x) => x.email.toLowerCase() === c.user!.email.toLowerCase());
  return t?.assignments.length ? t.assignments.map((a) => a.classId) : null;
}
function assertClass(c: Ctx, classId: string) { const ids = teacherClassIds(c); if (ids && !ids.includes(classId)) throw new HttpErr(403, 'You can only manage tests for your assigned classes'); }
const classStudents = (iid: string, classId: string, sectionId?: string | null) => db.students.filter((s) => s.iid === iid && s.classId === classId && s.status === 'ACTIVE' && (!sectionId || s.sectionId === sectionId)).sort((a, b) => (Number(a.rollNo) || 0) - (Number(b.rollNo) || 0) || a.firstName.localeCompare(b.firstName));
function asmStats(a: any) {
  const studs = classStudents(a.iid, a.classId, a.sectionId);
  const res = db.results.filter((r) => r.assessmentId === a.id && studs.some((s) => s.id === r.studentId));
  const marks = res.filter((r) => !r.absent && r.marks !== null).map((r) => r.marks as number);
  return { entered: res.filter((r) => r.absent || r.marks !== null).length, total: studs.length, absent: res.filter((r) => r.absent).length, average: marks.length ? pct1(marks.reduce((x, y) => x + y, 0) / marks.length) : 0, highest: marks.length ? Math.max(...marks) : 0, lowest: marks.length ? Math.min(...marks) : 0, passPercent: marks.length ? Math.round((marks.filter((m) => m >= a.passMarks).length / marks.length) * 100) : 0 };
}
const asmView = (a: any) => ({ ...a, iid: undefined, className: className(a.classId), sectionName: db.classes.find((x) => x.id === a.classId)?.sections.find((s) => s.id === a.sectionId)?.name, subjectName: db.subjects.find((x) => x.id === a.subjectId)?.name, stats: asmStats(a) });
function validateAsm(c: Ctx, b: any) {
  const errors: Record<string, string> = {};
  if (!b.name?.trim()) errors.name = 'Test name is required';
  if (!tenant(db.classes, c).some((x) => x.id === b.classId)) errors.classId = 'Select a class';
  if (b.subjectId && !tenant(db.subjects, c).some((x) => x.id === b.subjectId && x.classId === b.classId)) errors.subjectId = 'Subject does not belong to this class';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? '')) errors.date = 'Date is required';
  const max = Number(b.maxMarks); const pass = Number(b.passMarks ?? 0);
  if (!(max > 0 && max <= 1000)) errors.maxMarks = 'Max marks must be 1 - 1000';
  if (!(pass >= 0 && pass <= max)) errors.passMarks = 'Pass marks must be between 0 and max marks';
  if (Object.keys(errors).length) throw bad(Object.values(errors)[0]!, errors);
  assertClass(c, b.classId);
  return { name: b.name.trim().slice(0, 80), type: ASM_TYPES.includes(b.type) ? b.type : 'OTHER', classId: b.classId, sectionId: b.sectionId || null, subjectId: b.subjectId || null, date: b.date, maxMarks: max, passMarks: pass, description: b.description?.trim()?.slice(0, 200) };
}
route('GET', '/assessments', P.STUDENT_VIEW, (c) => {
  const ids = teacherClassIds(c); const q = c.query;
  return tenant(db.assessments, c).filter((a) => (!ids || ids.includes(a.classId)) && (!q.classId || a.classId === q.classId) && (!q.subjectId || a.subjectId === q.subjectId) && (!q.from || a.date >= q.from) && (!q.to || a.date <= q.to))
    .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)).map(asmView);
});
route('POST', '/assessments', P.EXAM_MANAGE, (c) => { const a = { ...validateAsm(c, c.body), id: uid('asm'), iid: c.iid, createdBy: c.user!.name, createdAt: now() }; db.assessments.push(a); audit(c, 'CREATE', 'Test', a.id, `Test "${a.name}" for ${className(a.classId)} on ${a.date} (out of ${a.maxMarks})`); return asmView(a); });
route('PUT', '/assessments/:id', P.EXAM_MANAGE, (c) => {
  const a = find(db.assessments, c.params.id!, c, 'Test'); assertClass(c, a.classId); const v = validateAsm(c, c.body);
  const hasMarks = db.results.some((r) => r.assessmentId === a.id && r.marks !== null);
  if (hasMarks && v.classId !== a.classId) throw bad('Marks are already entered. The class cannot be changed.');
  if (hasMarks && db.results.some((r) => r.assessmentId === a.id && (r.marks ?? 0) > v.maxMarks)) throw bad('Some students already have more marks than the new maximum');
  Object.assign(a, v); audit(c, 'UPDATE', 'Test', a.id, `Test "${a.name}" updated`); return asmView(a);
});
route('DELETE', '/assessments/:id', P.EXAM_MANAGE, (c) => { const a = find(db.assessments, c.params.id!, c, 'Test'); assertClass(c, a.classId); const n = db.results.filter((r) => r.assessmentId === a.id && r.marks !== null).length; db.results = db.results.filter((r) => r.assessmentId !== a.id); db.assessments = db.assessments.filter((x) => x !== a); audit(c, 'DELETE', 'Test', a.id, `Test "${a.name}" (${className(a.classId)}) deleted with ${n} marks`); return {}; });
function resultRows(a: any) {
  const studs = classStudents(a.iid, a.classId, a.sectionId);
  const rows = studs.map((s) => { const r = db.results.find((x) => x.assessmentId === a.id && x.studentId === s.id); const p = r && !r.absent && r.marks !== null ? pct1((r.marks / a.maxMarks) * 100) : null; const g = s.guardians.find((x) => x.isPrimary) ?? s.guardians[0]; return { studentId: s.id, name: studentName(s), admissionNo: s.admissionNo, rollNo: s.rollNo, guardianPhone: g?.phone ?? s.phone, guardianName: g?.name, marks: r?.marks ?? null, absent: !!r?.absent, remark: r?.remark, percent: p, grade: gradeOf(p), rank: null as number | null }; });
  const sorted = rows.filter((r) => r.marks !== null && !r.absent).sort((x, y) => (y.marks as number) - (x.marks as number));
  sorted.forEach((r, i) => { r.rank = i > 0 && sorted[i - 1]!.marks === r.marks ? sorted[i - 1]!.rank : i + 1; });
  return rows;
}
route('GET', '/assessments/:id/results', P.STUDENT_VIEW, (c) => { const a = find(db.assessments, c.params.id!, c, 'Test'); const ids = teacherClassIds(c); if (ids && !ids.includes(a.classId)) throw new HttpErr(403, 'Not your class'); return { assessment: asmView(a), rows: resultRows(a) }; });
route('PUT', '/assessments/:id/results', P.EXAM_MANAGE, (c) => {
  const a = find(db.assessments, c.params.id!, c, 'Test'); assertClass(c, a.classId);
  if (a.date > today()) throw bad(`Marks can be entered on or after the test date (${a.date})`);
  const allowed = new Set(classStudents(c.iid, a.classId, a.sectionId).map((s) => s.id));
  const rows = Array.isArray(c.body.rows) ? c.body.rows : [];
  rows.forEach((r: any, i: number) => {
    if (!allowed.has(r.studentId)) throw bad(`Row ${i + 1}: student is not in this class`);
    if (!r.absent && r.marks !== null && r.marks !== '' && r.marks !== undefined) { const m = Number(r.marks); if (!(m >= 0 && m <= a.maxMarks) || Math.round(m * 2) !== m * 2) throw bad(`Marks must be between 0 and ${a.maxMarks} (half marks allowed)`, { [`rows.${i}.marks`]: 'Invalid' }); }
  });
  let n = 0;
  for (const r of rows) {
    const marks = r.absent || r.marks === null || r.marks === '' || r.marks === undefined ? null : Number(r.marks);
    const ex = db.results.find((x) => x.assessmentId === a.id && x.studentId === r.studentId);
    const remark = r.remark ? String(r.remark).trim().slice(0, 120) : undefined;
    if (ex) { if (ex.marks !== marks || ex.absent !== !!r.absent || ex.remark !== remark) n++; Object.assign(ex, { marks, absent: !!r.absent, remark, updatedBy: c.user!.name, updatedAt: now() }); }
    else if (marks !== null || r.absent) { db.results.push({ iid: c.iid, assessmentId: a.id, studentId: r.studentId, marks, absent: !!r.absent, remark, updatedBy: c.user!.name, updatedAt: now() }); n++; }
  }
  if (n) audit(c, 'UPDATE', 'Marks', a.id, `Marks saved for "${a.name}" (${className(a.classId)}): ${n} change(s)`);
  return { assessment: asmView(a), rows: resultRows(a) };
});
function studentPerf(iid: string, st: any) {
  const asms = db.assessments.filter((a) => a.iid === iid && a.classId === st.classId && (!a.sectionId || a.sectionId === st.sectionId) && a.date <= today()).sort((a, b) => a.date.localeCompare(b.date));
  const classmates = classStudents(iid, st.classId);
  const tests = asms.map((a) => {
    const rows = resultRows(a); const mine = rows.find((r) => r.studentId === st.id);
    const present = rows.filter((r) => r.marks !== null && !r.absent);
    const avg = present.length ? pct1((present.reduce((x, r) => x + (r.marks as number), 0) / present.length / a.maxMarks) * 100) : 0;
    return { assessmentId: a.id, name: a.name, type: a.type, subjectName: db.subjects.find((x) => x.id === a.subjectId)?.name, date: a.date, maxMarks: a.maxMarks, marks: mine?.marks ?? null, absent: !!mine?.absent, percent: mine?.percent ?? null, grade: mine?.grade ?? '-', classAverage: avg, rank: mine?.rank ?? null, classSize: present.length, passed: mine?.marks === null || mine?.marks === undefined ? null : (mine.marks as number) >= a.passMarks, remark: mine?.remark };
  }).filter((t) => t.classSize > 0 || t.marks !== null || t.absent);
  const taken = tests.filter((t) => t.percent !== null);
  const wavg = (l: typeof tests) => { const m = l.filter((t) => t.marks !== null && !t.absent); const max = m.reduce((s, t) => s + t.maxMarks, 0); return max ? pct1((m.reduce((s, t) => s + (t.marks as number), 0) / max) * 100) : null; };
  const average = wavg(tests);
  const classAverage = tests.length ? pct1(tests.reduce((s, t) => s + t.classAverage * t.maxMarks, 0) / tests.reduce((s, t) => s + t.maxMarks, 0)) : null;
  // monthly timeline
  const months = [...new Set(tests.map((t) => t.date.slice(0, 7)))].sort();
  const timeline = months.map((m) => { const l = tests.filter((t) => t.date.startsWith(m)); const ca = l.reduce((s, t) => s + t.maxMarks, 0); return { date: `${m}-01`, label: new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleString('en-IN', { month: 'short', year: '2-digit' }), percent: wavg(l), classAverage: ca ? pct1(l.reduce((s, t) => s + t.classAverage * t.maxMarks, 0) / ca) : 0 }; });
  const pts = timeline.filter((t) => t.percent !== null);
  let improvement: number | null = null;
  if (pts.length >= 2) { const k = Math.max(1, Math.floor(pts.length / 3)); const a1 = pts.slice(0, k).reduce((s, t) => s + t.percent!, 0) / k; const a2 = pts.slice(-k).reduce((s, t) => s + t.percent!, 0) / k; improvement = pct1(a2 - a1); }
  const trend = improvement === null ? 'NA' : improvement >= 3 ? 'UP' : improvement <= -3 ? 'DOWN' : 'STEADY';
  const subjNames = [...new Set(tests.map((t) => t.subjectName ?? 'General'))];
  const subjects = subjNames.map((n) => { const l = tests.filter((t) => (t.subjectName ?? 'General') === n); const p = l.filter((t) => t.percent !== null); const avg = wavg(l) ?? 0; return { subjectName: n, tests: p.length, average: avg, latest: p.length ? p[p.length - 1]!.percent : null, change: p.length >= 2 ? pct1(p[p.length - 1]!.percent! - p[0]!.percent!) : null, grade: gradeOf(p.length ? avg : null) }; }).sort((a, b) => b.average - a.average);
  const withTests = subjects.filter((x) => x.tests);
  // class rank by weighted average
  const avgs = classmates.map((s) => { const r = asms.map((a) => ({ a, r: db.results.find((x) => x.assessmentId === a.id && x.studentId === s.id) })).filter((x) => x.r && !x.r.absent && x.r.marks !== null); const mx = r.reduce((t, x) => t + x.a.maxMarks, 0); return { id: s.id, v: mx ? r.reduce((t, x) => t + (x.r!.marks as number), 0) / mx : -1 }; }).filter((x) => x.v >= 0).sort((a, b) => b.v - a.v);
  const rankIdx = avgs.findIndex((x) => x.id === st.id);
  const ratings = db.ratings.filter((r) => r.iid === iid && r.studentId === st.id).sort((a, b) => b.period.localeCompare(a.period) || b.createdAt.localeCompare(a.createdAt)).map(({ iid: _i, ...r }) => { void _i; return r; });
  const byCriterion = Object.fromEntries(CRITERIA.map((k) => [k, ratings.length ? pct1(ratings.reduce((s, r) => s + r.scores[k], 0) / ratings.length) : null]));
  const ratingAvg = ratings.length ? pct1(ratings.reduce((s, r) => s + r.overall, 0) / ratings.length) : null;
  const insights: string[] = [];
  if (improvement !== null) insights.push(improvement >= 3 ? `Improved by ${improvement} points since ${pts[0]!.label}. Good progress.` : improvement <= -3 ? `Scores dropped by ${Math.abs(improvement)} points since ${pts[0]!.label}. Needs attention.` : `Scores are steady since ${pts[0]!.label}.`);
  if (average !== null && classAverage !== null) insights.push(average >= classAverage ? `${pct1(average - classAverage)} points above the class average.` : `${pct1(classAverage - average)} points below the class average.`);
  if (withTests[0]) insights.push(`Strongest subject: ${withTests[0].subjectName} (${withTests[0].average}%).`);
  if (withTests.length > 1 && withTests[withTests.length - 1]!.average < 60) insights.push(`Needs more practice in ${withTests[withTests.length - 1]!.subjectName} (${withTests[withTests.length - 1]!.average}%).`);
  const missed = tests.filter((t) => t.absent).length;
  if (missed) insights.push(`Missed ${missed} test${missed > 1 ? 's' : ''}.`);
  const weakest = CRITERIA.map((k) => [k, byCriterion[k]] as const).filter(([, v]) => v !== null).sort((a, b) => (a[1] as number) - (b[1] as number))[0];
  if (weakest && (weakest[1] as number) < 3) insights.push(`Teachers rate ${weakest[0].toLowerCase()} lowest (${weakest[1]}/5).`);
  return {
    overall: { average, grade: gradeOf(average), testsTaken: taken.length, testsMissed: missed, classAverage, improvement, trend, bestSubject: withTests[0]?.subjectName, weakSubject: withTests.length > 1 ? withTests[withTests.length - 1]!.subjectName : undefined, rank: rankIdx >= 0 ? rankIdx + 1 : null, classSize: avgs.length },
    tests: [...tests].reverse(), subjects, timeline, ratings, rating: { average: ratingAvg, byCriterion, latest: ratings[0] }, insights,
  };
}
route('GET', '/students/:id/performance', P.STUDENT_VIEW, (c) => { const st = find(db.students, c.params.id!, c, 'Student'); const ids = teacherClassIds(c); if (ids && !ids.includes(st.classId)) throw new HttpErr(403, 'Not your class'); return studentPerf(c.iid, st); });
route('POST', '/students/:id/ratings', P.EXAM_MANAGE, (c) => {
  const st = find(db.students, c.params.id!, c, 'Student'); assertClass(c, st.classId);
  const b = c.body; const thisMonth = today().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(b.period ?? '') || b.period > thisMonth) throw bad('Choose this month or an earlier month', { period: 'Invalid month' });
  const scores: any = {};
  for (const k of CRITERIA) { const v = Number(b.scores?.[k]); if (!(v >= 1 && v <= 5 && Number.isInteger(v))) throw bad(`Give 1 to 5 stars for ${k.toLowerCase()}`, { [k]: 'Required' }); scores[k] = v; }
  const overall = pct1(CRITERIA.reduce((s, k) => s + scores[k], 0) / CRITERIA.length);
  const me = publicUser(c.user!);
  const ex = db.ratings.find((r) => r.iid === c.iid && r.studentId === st.id && r.period === b.period && (r.ratedById === me.staffId || r.ratedBy === c.user!.name));
  const comment = b.comment?.trim()?.slice(0, 300);
  if (ex) { Object.assign(ex, { scores, overall, comment, createdAt: now() }); audit(c, 'UPDATE', 'Rating', ex.id, `Rating for ${studentName(st)} (${b.period}) updated: ${overall}/5`); return ex; }
  const r = { id: uid('rat'), iid: c.iid, studentId: st.id, period: b.period, scores, overall, comment, ratedBy: c.user!.name, ratedById: me.staffId ?? undefined, createdAt: now() };
  db.ratings.push(r); audit(c, 'CREATE', 'Rating', r.id, `Rated ${studentName(st)} for ${b.period}: ${overall}/5`); return r;
});
route('DELETE', '/students/:id/ratings/:rid', P.EXAM_MANAGE, (c) => {
  const r = find(db.ratings, c.params.rid!, c, 'Rating'); const me = publicUser(c.user!);
  if (!me.permissions.includes(P.ACADEMIC_MANAGE) && r.ratedBy !== c.user!.name) throw new HttpErr(403, 'You can only delete your own ratings');
  db.ratings = db.ratings.filter((x) => x !== r); audit(c, 'DELETE', 'Rating', r.id, `Rating ${r.period} removed`); return {};
});

// ------------------------------------------------------------------ insights: day / week / month / year analytics
type Bucket = { key: string; label: string; from: string; to: string; future: boolean };
function periodOf(period: string, date: string) {
  const d = pd(date); const t = today();
  const iso = (x: Date) => toISODate(x);
  const add = (x: Date, n: number) => { const y = new Date(x); y.setDate(y.getDate() + n); return y; };
  let from: Date; let to: Date; let prevFrom: Date; let prevTo: Date; let label: string; const buckets: Bucket[] = [];
  const dayB = (x: Date, lbl: string) => { const k = iso(x); buckets.push({ key: k, label: lbl, from: k, to: k, future: k > t }); };
  if (period === 'DAY') {
    from = to = d; prevFrom = prevTo = add(d, -1);
    label = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    for (let k = 6; k >= 0; k--) { const x = add(d, -k); dayB(x, x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })); }
  } else if (period === 'WEEK') {
    const mon = add(d, -((d.getDay() + 6) % 7)); from = mon; to = add(mon, 6); prevFrom = add(mon, -7); prevTo = add(mon, -1);
    label = `${mon.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} - ${to.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    for (let k = 0; k < 7; k++) { const x = add(mon, k); dayB(x, x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })); }
  } else if (period === 'YEAR') {
    from = new Date(d.getFullYear(), 0, 1); to = new Date(d.getFullYear(), 11, 31); prevFrom = new Date(d.getFullYear() - 1, 0, 1); prevTo = new Date(d.getFullYear() - 1, 11, 31);
    label = String(d.getFullYear());
    for (let m = 0; m < 12; m++) { const a = new Date(d.getFullYear(), m, 1); const b = new Date(d.getFullYear(), m + 1, 0); buckets.push({ key: iso(a).slice(0, 7), label: a.toLocaleString('en-IN', { month: 'short' }), from: iso(a), to: iso(b), future: iso(a) > t }); }
  } else {
    from = new Date(d.getFullYear(), d.getMonth(), 1); to = new Date(d.getFullYear(), d.getMonth() + 1, 0); prevFrom = new Date(d.getFullYear(), d.getMonth() - 1, 1); prevTo = new Date(d.getFullYear(), d.getMonth(), 0);
    label = from.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    for (let x = new Date(from); x <= to; x = add(x, 1)) dayB(x, String(x.getDate()));
  }
  return { from: iso(from), to: iso(to), prevFrom: iso(prevFrom), prevTo: iso(prevTo), label, buckets };
}
const inR = (date: string | undefined | null, a: string, b: string) => !!date && date >= a && date <= b;
const pctOf = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : null);

/** Headline numbers for a date range (used for this period and the previous one). */
function insightKpis(iid: string, from: string, to: string, classId?: string) {
  const t = today(); const end = to < t ? to : t;
  const studs = db.students.filter((s) => s.iid === iid && (!classId || s.classId === classId));
  const ids = new Set(studs.map((s) => s.id));
  const att = from > end ? [] : db.studentAttendance.filter((a) => a.iid === iid && ids.has(a.studentId) && inR(a.date, from, end));
  const pres = att.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
  const sess = from > end ? [] : sessionsFor(iid, from, end, { classId });
  const held = sess.filter((x: any) => x.conducted).length; const sched = sess.filter((x: any) => x.status !== 'CANCELLED').length;
  const asms = db.assessments.filter((a) => a.iid === iid && inR(a.date, from, end) && (!classId || a.classId === classId));
  const res = db.results.filter((r) => asms.some((a) => a.id === r.assessmentId) && !r.absent && r.marks !== null && ids.has(r.studentId));
  const maxOf = (r: { assessmentId: string }) => asms.find((a) => a.id === r.assessmentId)!.maxMarks;
  const scoreSum = res.reduce((x, r) => x + (r.marks as number), 0); const maxSum = res.reduce((x, r) => x + maxOf(r), 0);
  const staffAtt = db.staffAttendance.filter((a) => a.iid === iid && inR(a.date, from, end) && a.status !== 'HOLIDAY');
  const sp = staffAtt.reduce((x, a) => x + (a.status === 'PRESENT' || a.status === 'LATE' ? 1 : a.status === 'HALF_DAY' ? 0.5 : 0), 0);
  return {
    studentAttendance: pctOf(pres, att.length), attendanceMarked: att.length, absences: att.filter((a) => a.status === 'ABSENT').length,
    classesHeld: held, classesScheduled: sched, classesCancelled: sess.filter((x: any) => x.status === 'CANCELLED').length,
    tests: asms.length, testAverage: pctOf(scoreSum, maxSum), upcomingTests: db.assessments.filter((a) => a.iid === iid && a.date > t && inR(a.date, from, to) && (!classId || a.classId === classId)).length,
    admissions: studs.filter((s) => inR(s.joinDate, from, to)).length,
    feesCollected: r2(db.payments.filter((p) => p.iid === iid && p.status === 'ACTIVE' && inR(p.paidOn, from, to) && (!classId || ids.has(p.studentId))).reduce((x, p) => x + p.amount, 0)),
    staffAttendance: pctOf(sp, staffAtt.length), staffLate: staffAtt.filter((a) => a.status === 'LATE').length,
    hostelCheckIns: db.allocations.filter((a) => a.iid === iid && a.status !== 'CANCELLED' && inR(a.startDate, from, to)).length,
  };
}

route('GET', '/insights', P.DASHBOARD_VIEW, (c) => {
  const period = ['DAY', 'WEEK', 'MONTH', 'YEAR'].includes(String(c.query.period)) ? String(c.query.period) : 'WEEK';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(c.query.date)) ? String(c.query.date) : today();
  const classId = c.query.classId || undefined;
  if (classId) find(db.classes, classId, c, 'Class');
  const P_ = periodOf(period, date); const t = today(); const end = P_.to < t ? P_.to : t;
  const me = publicUser(c.user!); const can = (p: string) => me.permissions.includes(p);
  const mods = instOf(c).subscription.modules;
  const iid = c.iid;
  // For DAY the charts show the 7 days up to that day; numbers cover the day itself.
  const chartFrom = P_.buckets[0]!.from; const chartTo = P_.buckets[P_.buckets.length - 1]!.to; const chartEnd = chartTo < t ? chartTo : t;
  const series = () => Object.fromEntries(P_.buckets.map((b) => [b.key, { label: b.label, future: b.future }])) as Record<string, any>;
  // While a period is still running, compare with the same number of days of the previous period (fair "so far" comparison).
  const isCurrent = P_.from <= t && t <= P_.to;
  let prevTo = P_.prevTo;
  if (isCurrent) { const x = pd(P_.prevFrom); x.setDate(x.getDate() + daysBetween(P_.from, t)); const y = toISODate(x); if (y < prevTo) prevTo = y; }
  const out: any = { period, date, label: P_.label, from: P_.from, to: P_.to, prevFrom: P_.prevFrom, prevTo, isCurrent, kpis: insightKpis(iid, P_.from, P_.to, classId), prev: insightKpis(iid, P_.prevFrom, prevTo, classId) };

  // ---------------- students: attendance, classes, tests, admissions, fees
  if (mods.includes('STUDENTS')) {
    const studs = db.students.filter((s) => s.iid === iid && (!classId || s.classId === classId));
    const ids = new Set(studs.map((s) => s.id));
    const sr = series();
    const attAll = db.studentAttendance.filter((a) => a.iid === iid && ids.has(a.studentId) && inR(a.date, chartFrom, chartEnd));
    for (const b of P_.buckets) { const l = attAll.filter((a) => a.date >= b.from && a.date <= b.to); const p = l.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length; Object.assign(sr[b.key], { attendance: b.future ? null : pctOf(p, l.length), absent: l.filter((a) => a.status === 'ABSENT').length }); }
    const att = attAll.filter((a) => inR(a.date, P_.from, end));
    const classes = db.classes.filter((x) => x.iid === iid && (!classId || x.id === classId)).sort((a, b) => a.displayOrder - b.displayOrder);
    const sessAll = chartFrom > chartEnd ? [] : sessionsFor(iid, chartFrom, chartTo < t ? chartTo : chartTo, { classId });
    for (const b of P_.buckets) { const l = sessAll.filter((x: any) => x.date >= b.from && x.date <= b.to); Object.assign(sr[b.key], { held: l.filter((x: any) => x.conducted).length, cancelled: l.filter((x: any) => x.status === 'CANCELLED').length, notTaken: l.filter((x: any) => x.status !== 'CANCELLED' && !x.conducted && x.date < t).length, upcoming: l.filter((x: any) => x.status !== 'CANCELLED' && x.date >= t && !x.conducted).length }); }
    const sess = sessAll.filter((x: any) => inR(x.date, P_.from, P_.to));
    const asms = db.assessments.filter((a) => a.iid === iid && (!classId || a.classId === classId));
    const resultsOf = (aid: string) => db.results.filter((r) => r.assessmentId === aid && ids.has(r.studentId));
    for (const b of P_.buckets) {
      const l = asms.filter((a) => a.date >= b.from && a.date <= b.to && a.date <= t);
      let sum = 0; let max = 0; l.forEach((a) => resultsOf(a.id).filter((r) => !r.absent && r.marks !== null).forEach((r) => { sum += r.marks as number; max += a.maxMarks; }));
      Object.assign(sr[b.key], { tests: l.length, testAverage: pctOf(sum, max) });
    }
    const pa = db.payments.filter((p) => p.iid === iid && p.status === 'ACTIVE' && (!classId || ids.has(p.studentId)));
    for (const b of P_.buckets) Object.assign(sr[b.key], { fees: r2(pa.filter((p) => p.paidOn >= b.from && p.paidOn <= b.to).reduce((x, p) => x + p.amount, 0)), admissions: studs.filter((s) => inR(s.joinDate, b.from, b.to)).length });
    const periodTests = asms.filter((a) => inR(a.date, P_.from, P_.to)).sort((a, b) => b.date.localeCompare(a.date));
    // student-level performance in the period
    const perStudent = studs.filter((s) => s.status === 'ACTIVE').map((s) => {
      const recs = att.filter((a) => a.studentId === s.id); const pres = recs.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
      let sum = 0; let max = 0; let n = 0; periodTests.filter((a) => a.date <= t).forEach((a) => { const r = db.results.find((x) => x.assessmentId === a.id && x.studentId === s.id); if (r && !r.absent && r.marks !== null) { sum += r.marks; max += a.maxMarks; n++; } });
      return { studentId: s.id, name: studentName(s), className: className(s.classId), attendance: pctOf(pres, recs.length), daysMarked: recs.length, absent: recs.filter((a) => a.status === 'ABSENT').length, testAverage: pctOf(sum, max), testsTaken: n };
    });
    const subj: Record<string, { sum: number; max: number; n: number }> = {};
    periodTests.filter((a) => a.date <= t).forEach((a) => { const nm = db.subjects.find((x) => x.id === a.subjectId)?.name ?? 'General'; const o = (subj[nm] ??= { sum: 0, max: 0, n: 0 }); o.n++; resultsOf(a.id).filter((r) => !r.absent && r.marks !== null).forEach((r) => { o.sum += r.marks as number; o.max += a.maxMarks; }); });
    out.students = {
      series: P_.buckets.map((b) => ({ key: b.key, ...sr[b.key] })),
      totals: { active: studs.filter((s) => s.status === 'ACTIVE').length, absent: att.filter((a) => a.status === 'ABSENT').length, late: att.filter((a) => a.status === 'LATE').length, leave: att.filter((a) => a.status === 'LEAVE').length },
      byClass: classes.map((cl) => {
        const cIds = new Set(studs.filter((s) => s.classId === cl.id).map((s) => s.id)); const l = att.filter((a) => cIds.has(a.studentId)); const p = l.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
        const cs = sess.filter((x: any) => x.classId === cl.id); const ct = periodTests.filter((a) => a.classId === cl.id && a.date <= t);
        let sum = 0; let max = 0; ct.forEach((a) => resultsOf(a.id).filter((r) => !r.absent && r.marks !== null).forEach((r) => { sum += r.marks as number; max += a.maxMarks; }));
        return { classId: cl.id, className: cl.name, students: cIds.size, attendance: pctOf(p, l.length), absent: l.filter((a) => a.status === 'ABSENT').length, scheduled: cs.filter((x: any) => x.status !== 'CANCELLED' && x.date <= t).length, held: cs.filter((x: any) => x.conducted).length, cancelled: cs.filter((x: any) => x.status === 'CANCELLED' && x.date <= t).length, upcoming: cs.filter((x: any) => x.status !== 'CANCELLED' && x.date >= t && !x.conducted).length, tests: ct.length, testAverage: pctOf(sum, max) };
      }),
      sessions: period === 'DAY' ? sess.map((x: any) => ({ key: x.key, className: x.className, sectionName: x.sectionName, subjectName: x.subjectName, staffName: x.staffName, startTime: x.startTime, endTime: x.endTime, status: x.status, conducted: x.conducted ?? null, note: x.note })) : [],
      tests: periodTests.slice(0, 40).map((a) => { const v = asmView(a); return { id: a.id, name: a.name, type: a.type, date: a.date, className: v.className, subjectName: v.subjectName, maxMarks: a.maxMarks, upcoming: a.date > t, average: v.stats.entered ? pctOf(v.stats.average, a.maxMarks) : null, passPercent: v.stats.entered ? v.stats.passPercent : null, entered: v.stats.entered, total: v.stats.total }; }),
      subjects: Object.entries(subj).map(([name, o]) => ({ name, tests: o.n, average: pctOf(o.sum, o.max) })).sort((a, b) => (b.average ?? 0) - (a.average ?? 0)),
      topStudents: perStudent.filter((x) => x.testsTaken).sort((a, b) => (b.testAverage ?? 0) - (a.testAverage ?? 0)).slice(0, 5),
      needHelp: perStudent.filter((x) => x.testsTaken && (x.testAverage ?? 100) < 50).sort((a, b) => (a.testAverage ?? 0) - (b.testAverage ?? 0)).slice(0, 5),
      lowAttendance: perStudent.filter((x) => x.daysMarked >= (period === 'DAY' ? 1 : 2) && (x.attendance ?? 100) < 75).sort((a, b) => (a.attendance ?? 0) - (b.attendance ?? 0)).slice(0, 8),
      outstanding: can(P.REPORT_VIEW) && mods.includes('FEES') ? r2(studs.reduce((x, s) => x + studentDue(s.id), 0)) : null,
      showFees: can(P.REPORT_VIEW) && mods.includes('FEES'),
    };
  }

  // ---------------- teachers & staff
  if (mods.includes('STAFF') && can(P.STAFF_ATTENDANCE)) {
    const staff = db.staff.filter((s) => s.iid === iid && s.status === 'ACTIVE');
    const sa = db.staffAttendance.filter((a) => a.iid === iid && inR(a.date, chartFrom, chartEnd));
    const sessAll = chartFrom > chartEnd ? [] : sessionsFor(iid, chartFrom, chartEnd);
    const cnt = (l: typeof sa, st: string) => l.filter((a) => a.status === st).length;
    const ser = P_.buckets.map((b) => { const l = sa.filter((a) => a.date >= b.from && a.date <= b.to); const w = l.filter((a) => a.status !== 'HOLIDAY'); const p = w.reduce((x, a) => x + (a.status === 'PRESENT' || a.status === 'LATE' ? 1 : a.status === 'HALF_DAY' ? 0.5 : 0), 0); return { key: b.key, label: b.label, future: b.future, present: cnt(l, 'PRESENT'), late: cnt(l, 'LATE'), halfDay: cnt(l, 'HALF_DAY'), absent: cnt(l, 'ABSENT'), leave: cnt(l, 'LEAVE'), attendance: b.future ? null : pctOf(p, w.length) }; });
    const inP = sa.filter((a) => inR(a.date, P_.from, end)); const sessP = sessAll.filter((x: any) => inR(x.date, P_.from, end));
    out.staff = {
      series: ser,
      totals: { staff: staff.length, present: cnt(inP, 'PRESENT'), late: cnt(inP, 'LATE'), halfDay: cnt(inP, 'HALF_DAY'), absent: cnt(inP, 'ABSENT'), leave: cnt(inP, 'LEAVE') },
      people: staff.map((s) => {
        const l = inP.filter((a) => a.staffId === s.id); const mine = sessP.filter((x: any) => x.staffId === s.id && x.status !== 'CANCELLED'); const done = mine.filter((x: any) => x.conducted);
        const lateStarts = done.map((x: any) => x.conducted.lateMinutes ?? 0);
        const lateMins = l.filter((a) => a.status === 'LATE').map((a) => lateBy(shiftOf(c, s), a.checkIn));
        return { staffId: s.id, name: s.name, designation: s.designation, staffType: s.staffType, present: cnt(l, 'PRESENT'), late: cnt(l, 'LATE'), halfDay: cnt(l, 'HALF_DAY'), absent: cnt(l, 'ABSENT'), leave: cnt(l, 'LEAVE'), marked: l.length, avgLateMinutes: lateMins.length ? Math.round(lateMins.reduce((x, y) => x + y, 0) / lateMins.length) : 0, classesScheduled: mine.length, classesTaken: done.length, avgClassDelay: lateStarts.length ? Math.round(lateStarts.reduce((x: number, y: number) => x + y, 0) / lateStarts.length) : null };
      }).sort((a, b) => b.classesScheduled - a.classesScheduled || a.name.localeCompare(b.name)),
      leaves: { applied: db.leaves.filter((l) => l.iid === iid && inR(l.appliedAt?.slice(0, 10), P_.from, P_.to)).length, approvedDays: db.leaves.filter((l) => l.iid === iid && l.status === 'APPROVED' && l.fromDate <= P_.to && l.toDate >= P_.from).reduce((x, l) => x + l.days, 0), pending: db.leaves.filter((l) => l.iid === iid && l.status === 'PENDING').length },
      payroll: mods.includes('PAYROLL') && can(P.PAYROLL_VIEW) ? (() => { const ps = db.payslips.filter((p) => p.iid === iid && p.month >= P_.from.slice(0, 7) && p.month <= P_.to.slice(0, 7)); return { payslips: ps.length, net: r2(ps.reduce((x, p) => x + p.net, 0)), paid: ps.filter((p) => p.status === 'PAID').length }; })() : null,
    };
  }

  // ---------------- hostel
  if (mods.includes('HOSTEL') && can(P.HOSTEL_VIEW)) {
    const hostels = db.hostels.filter((h) => h.iid === iid);
    const beds = db.beds.filter((b) => b.iid === iid);
    const allocs = db.allocations.filter((a) => a.iid === iid && a.status !== 'CANCELLED');
    const occOn = (d: string, hostelId?: string) => allocs.filter((a) => (!hostelId || a.hostelId === hostelId) && a.startDate <= d && (!a.actualEndDate || a.actualEndDate > d)).length;
    const charges = db.charges.filter((ch) => ch.iid === iid && (ch as any).source === 'HOSTEL');
    out.hostel = {
      series: P_.buckets.map((b) => { const d = b.to < t ? b.to : t; return { key: b.key, label: b.label, future: b.future, occupied: b.future ? null : occOn(d), occupancy: b.future ? null : pctOf(occOn(d), beds.length), checkIns: allocs.filter((a) => a.startDate >= b.from && a.startDate <= b.to).length, checkOuts: allocs.filter((a) => a.actualEndDate && a.actualEndDate >= b.from && a.actualEndDate <= b.to).length }; }),
      totals: { beds: beds.length, occupiedNow: occOn(t), checkIns: allocs.filter((a) => inR(a.startDate, P_.from, P_.to)).length, checkOuts: allocs.filter((a) => inR(a.actualEndDate, P_.from, P_.to)).length, endingSoon: allocs.filter((a) => a.status === 'ACTIVE' && a.plannedEndDate && a.plannedEndDate >= t && daysBetween(t, a.plannedEndDate) <= 15).length,
        billed: r2(charges.filter((ch) => inR(ch.dueDate, P_.from, P_.to)).reduce((x, ch) => x + ch.amount, 0)), due: r2(charges.reduce((x, ch) => x + dueOf(ch), 0)) },
      hostels: hostels.map((h) => { const hb = beds.filter((b) => db.rooms.find((r) => r.id === b.roomId)?.hostelId === h.id).length; const o = occOn(t, h.id); return { hostelId: h.id, name: h.name, type: h.type, beds: hb, occupied: o, occupancy: pctOf(o, hb) }; }),
    };
  }
  return out;
});

function moduleFor(path: string): Module | null {
  if (/^\/staff\/[^/]+\/payslips/.test(path) || path.startsWith('/payroll')) return 'PAYROLL';
  if (/^\/students\/[^/]+\/hostel-allocations/.test(path)) return 'HOSTEL';
  if (/^\/students\/[^/]+\/(ledger|statement)/.test(path)) return 'FEES';
  if (/^\/(students|student-attendance|timetable|sessions|assessments)/.test(path)) return 'STUDENTS';
  if (path.startsWith('/attendance-requests')) return 'STAFF';
  if (/^\/(fee-|payments|reports\/(defaulters|collections))/.test(path)) return 'FEES';
  if (/^\/(hostels|rooms|hostel-allocations)/.test(path)) return 'HOSTEL';
  if (/^\/(staff|staff-attendance|leaves|me\/)/.test(path)) return 'STAFF';
  if (/^\/(expenses|reports\/income-expense)/.test(path)) return 'EXPENSES';
  return null;
}
function fileToDataUrl(fd: unknown): Promise<string> {
  const file = fd instanceof FormData ? fd.get('file') : null;
  if (!(file instanceof File)) return Promise.reject(bad('File is required'));
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return Promise.reject(bad('Only PNG, JPG or WEBP images are allowed'));
  if (file.size > 3 * 1024 * 1024) return Promise.reject(bad('Image must be under 3 MB'));
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(bad('Could not read file')); r.readAsDataURL(file); });
}

async function handle(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const method = (config.method ?? 'get').toUpperCase();
  const path = (config.url ?? '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/api\/v1/, '').split('?')[0]!;
  const auth = config.headers?.get?.('Authorization') as string | undefined ?? (config.headers as any)?.Authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
  const user = token ? db.users.find((u) => u.id === tokens.get(token)) ?? null : null;
  let body: any = config.data;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { /* raw */ } }
  const query = { ...(config.params ?? {}) };
  const idem = config.headers?.get?.('Idempotency-Key'); if (idem) query.__idem = idem;

  await new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
  const respond = (status: number, data: any): AxiosResponse => ({ data, status, statusText: String(status), headers: {}, config, request: {} });
  const fail = (status: number, data: any) => { throw new AxiosError(data.detail ?? 'Error', String(status), config, {}, respond(status, data)); };

  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(path);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)]));
    if (r.perm !== null) {
      if (!user) return fail(401, { title: 'Unauthorized', status: 401, detail: 'Authentication required' });
      if (user.status === 'DISABLED') return fail(403, { title: 'Forbidden', status: 403, detail: 'Account disabled' });
      if (user.iid) {
        const inst = db.institutions.find((i) => i.id === user.iid)!;
        const st = subStatus(inst);
        const contact = `${db.platform.companyName} (${db.platform.supportPhone}, ${db.platform.supportEmail})`;
        if (st === 'SUSPENDED' && !path.startsWith('/auth/')) return fail(403, { title: 'Suspended', status: 403, detail: `This institution is deactivated. Contact ${contact}.` });
        if (st === 'EXPIRED' && method !== 'GET' && !path.startsWith('/auth/') && !path.startsWith('/billing')) return fail(402, { title: 'Subscription expired', status: 402, detail: `Your plan expired on ${inst.subscription.validUntil}. Your data is safe and read-only. Contact ${contact} to renew.` });
        const mod = moduleFor(path);
        if (mod && !inst.subscription.modules.includes(mod)) return fail(403, { title: 'Not in plan', status: 403, detail: `This feature is not part of your plan. Contact ${contact} to enable it.` });
      }
      if (r.perm && !publicUser(user).permissions.includes(r.perm)) return fail(403, { title: 'Forbidden', status: 403, detail: 'You do not have permission to do this.' });
    }
    try {
      const data = await r.handler({ params, query, body, user, iid: user?.iid ?? '', ip: '127.0.0.1' });
      if (method !== 'GET') save(db);
      return respond(method === 'POST' ? 201 : 200, structuredClone(data ?? {}));
    } catch (e) {
      if (e instanceof HttpErr) return fail(e.status, { title: e.status === 400 ? 'Validation failed' : 'Error', status: e.status, detail: e.detail, errors: e.errors, ...e.extra });
      console.error('[mock]', e);
      return fail(500, { title: 'Server error', status: 500, detail: 'Unexpected error' });
    }
  }
  return fail(404, { title: 'Not found', status: 404, detail: `No mock route for ${method} ${path}` });
}

export function installMock(instance: AxiosInstance) {
  instance.defaults.adapter = handle;
   
  console.info('%c[TuitionHub] Demo mode: using the in-browser mock API (VITE_USE_MOCK=true)', 'color:#2563EB');
}
export function resetMockData() { localStorage.removeItem(DB_KEY); sessionStorage.removeItem(REFRESH_KEY); db = load(); }
