/** HH:mm helpers. All times are institution-local wall-clock times. */
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const toMinutes = (t?: string | null) => { if (!t || !TIME_RE.test(t)) return null; const [h, m] = t.split(':').map(Number); return h! * 60 + m!; };
export const fromMinutes = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
export function fmtTime(t?: string | null) {
  const m = toMinutes(t); if (m === null) return '-';
  const h = Math.floor(m / 60); const mm = String(m % 60).padStart(2, '0');
  return `${((h + 11) % 12) + 1}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}
export const fmtRange = (a?: string | null, b?: string | null) => `${fmtTime(a)} - ${fmtTime(b)}`;
export const nowHHmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const overlaps = (a1: string, a2: string, b1: string, b2: string) => (toMinutes(a1)! < toMinutes(b2)!) && (toMinutes(b1)! < toMinutes(a2)!);
export const durationMin = (a?: string | null, b?: string | null) => { const x = toMinutes(a); const y = toMinutes(b); return x === null || y === null ? null : y - x; };
export const fmtDuration = (min?: number | null) => (min == null ? '-' : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`);
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
