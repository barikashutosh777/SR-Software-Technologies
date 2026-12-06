/** Client-side guards. They improve UX and reduce risk, but the API must enforce the same rules. */

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHexColor = (v: string) => HEX.test(v);

/** "#1E3A8A" -> "30 58 138" for CSS variables. Invalid input falls back to the default brand colour,
 *  so a tampered branding value can never inject arbitrary CSS. */
export function hexToRgbTriplet(hex: string, fallback = '30 58 138'): string {
  if (!isHexColor(hex)) return fallback;
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

export function shade(hex: string, factor: number): string {
  if (!isHexColor(hex)) return '#1E3A8A';
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.max(0, Math.min(255, Math.round(factor < 0 ? c * (1 + factor) : c + (255 - c) * factor))),
  );
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

/** Only allow https (or same-origin / blob / data:image) URLs for images coming from the API. */
export function safeImageUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  try {
    if (url.startsWith('blob:') || /^data:image\/(png|jpe?g|webp|gif);base64,/.test(url)) return url;
    const u = new URL(url, window.location.origin);
    if (u.protocol === 'https:' || u.origin === window.location.origin) return u.toString();
  } catch {
    /* ignore */
  }
  return undefined;
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const DOC_TYPES = [...IMAGE_TYPES, 'application/pdf'];

export function validateFile(file: File, opts: { types: string[]; maxMb: number }): string | null {
  if (!opts.types.includes(file.type)) return `Allowed file types: ${opts.types.map((t) => t.split('/')[1]).join(', ')}`;
  if (file.size > opts.maxMb * 1024 * 1024) return `File must be smaller than ${opts.maxMb} MB`;
  return null;
}

/** Slugs come from URLs; keep them to a strict charset before using them anywhere. */
export const isValidSlug = (s: string) => /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/.test(s);

/** Prevent open redirects: only allow internal paths. */
export function safeRedirect(path: string | null | undefined, fallback = '/app/dashboard') {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return fallback;
  return path;
}

/** Neutralise spreadsheet formula injection when exporting CSV (=, +, -, @ prefixes). */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const passwordRules = {
  min: 8,
  regex: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/,
  message: 'At least 8 characters with upper and lower case letters, a number and a symbol',
};
