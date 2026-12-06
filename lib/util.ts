import crypto from 'node:crypto';
import { ApiError } from './errors';

// ---------------------------------------------------------------- tokens & hashes (same formats as the Java API)
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const digits = (n: number) => Array.from({ length: n }, () => crypto.randomInt(10)).join('');
export const sha256 = (v: string) => crypto.createHash('sha256').update(v, 'utf8').digest('hex');
export const same = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const uuid = () => crypto.randomUUID();
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// ---------------------------------------------------------------- phone numbers (E.164)
export function normalizePhone(raw: unknown, cc = '91'): string {
  if (raw == null || String(raw).trim() === '') throw ApiError.bad('Mobile number is required', 'phone', 'Required');
  const s = String(raw).trim();
  let plus = s.startsWith('+');
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) { d = d.slice(2); plus = true; }
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (!plus && d.length === 10 && '6789'.includes(d[0]) && cc === '91') return '+91' + d;
  if (!plus && d.length === 12 && d.startsWith('91') && '6789'.includes(d[2])) return '+' + d;
  if (plus && d.length >= 8 && d.length <= 15 && d[0] !== '0') return '+' + d;
  throw ApiError.bad('Enter a valid 10-digit mobile number', 'phone', 'Invalid mobile number');
}

// ---------------------------------------------------------------- passwords
const WEAK = new Set(['password1', 'password123', '12345678a', 'qwerty123', 'admin123', 'welcome1', 'abc12345', 'pass1234', 'india123', 'test1234', 'letmein1', 'iloveyou1', 'password@123', 'admin@123']);
export function checkPassword(p: unknown, field: string) {
  const s = typeof p === 'string' ? p : '';
  if (s.length < 8) throw ApiError.bad('Password must be at least 8 characters', field, 'At least 8 characters');
  if (Buffer.byteLength(s, 'utf8') > 64) throw ApiError.bad('Password must be at most 64 characters', field, 'Too long');
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) throw ApiError.bad('Password must have at least one letter and one number', field, 'Use letters and numbers');
  if (WEAK.has(s.toLowerCase())) throw ApiError.bad('This password is too common. Choose another.', field, 'Too common');
}

// ---------------------------------------------------------------- small helpers
export const trim = (v: unknown, max: number): string | null => {
  if (v == null) return null;
  const t = String(v).trim();
  return t.length > max ? t.slice(0, max) : t;
};
export const blank = (v: unknown) => v == null || String(v).trim() === '';
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const lower = (v: unknown) => (v == null ? '' : String(v).trim().toLowerCase());
export const r2 = (v: number) => Math.round(v * 100) / 100;
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export function todayIst(): Date { const d = new Date(Date.now() + 5.5 * 3600_000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000);
export function addMonths(d: Date, n: number) { const r = new Date(d); r.setUTCMonth(r.getUTCMonth() + n); return r; }
export const parseDate = (s: unknown): Date | null => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  return isNaN(d.getTime()) ? null : d;
};
export const dateStr = (v: unknown): string | null => (v == null ? null : v instanceof Date ? isoDate(v) : String(v).slice(0, 10));
