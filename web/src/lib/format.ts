const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');

export const money = (v: number | null | undefined) => inr.format(Number(v ?? 0));
export const number = (v: number | null | undefined) => num.format(Number(v ?? 0));

/** Round to paise to avoid floating point drift in UI totals (the API is the source of truth). */
export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function parseDate(d: string | Date): Date {
  if (d instanceof Date) return d;
  // Treat YYYY-MM-DD as a local date (not UTC) so it never shifts by a day.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(d);
}

export function fmtDate(d?: string | Date | null) {
  if (!d) return '-';
  const x = parseDate(d);
  if (Number.isNaN(x.getTime())) return '-';
  return `${String(x.getDate()).padStart(2, '0')}-${MONTHS[x.getMonth()]}-${x.getFullYear()}`;
}

export function fmtDateTime(d?: string | null) {
  if (!d) return '-';
  const x = new Date(d);
  return `${fmtDate(x)} ${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
}

export function toISODate(d: Date = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysBetween(a: string | Date, b: string | Date) {
  const ms = parseDate(b).setHours(0, 0, 0, 0) - parseDate(a).setHours(0, 0, 0, 0);
  return Math.round(ms / 86_400_000);
}

/** "10 months 5 days" between two dates (inclusive start). */
export function durationLabel(from: string, to: string) {
  const a = parseDate(from); const b = parseDate(to);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  let days = b.getDate() - a.getDate() + 1;
  if (days < 0) { months -= 1; days += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
  const monthsInDays = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
  if (days >= monthsInDays) { months += 1; days -= monthsInDays; }
  const parts = [];
  if (months > 0) parts.push(`${months} month${months > 1 ? 's' : ''}`);
  if (days > 0 || parts.length === 0) parts.push(`${days} day${days !== 1 ? 's' : ''}`);
  return parts.join(' ');
}

export const titleCase = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bUpi\b/g, 'UPI');
export const initials = (name: string) => name.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
