/**
 * Phone helpers for WhatsApp and call links.
 * Indian 10-digit mobiles get the +91 country code. Numbers that already carry a country code are kept.
 */
export function normalizePhone(raw?: string | null, defaultCountry = '91'): string | null {
  if (!raw) return null;
  const hadPlus = raw.trim().startsWith('+');
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d)) return defaultCountry + d;
  if (d.length === 12 && d.startsWith('91') && /^[6-9]/.test(d.slice(2))) return d;
  if (hadPlus && d.length >= 8 && d.length <= 15) return d;
  return null;
}

/** https://wa.me link. Opens WhatsApp app on phones and WhatsApp Web on computers. */
export function whatsappLink(phone?: string | null, text?: string): string | null {
  const n = normalizePhone(phone);
  if (!n) return null;
  const t = text?.trim() ? `?text=${encodeURIComponent(text.trim().slice(0, 1000))}` : '';
  return `https://wa.me/${n}${t}`;
}

export function telLink(phone?: string | null): string | null {
  const n = normalizePhone(phone);
  return n ? `tel:+${n}` : null;
}

/** Shows +91 98765 43210 style. */
export function displayPhone(phone?: string | null): string {
  const n = normalizePhone(phone);
  if (!n) return phone ?? '';
  return n.startsWith('91') && n.length === 12 ? `+91 ${n.slice(2, 7)} ${n.slice(7)}` : `+${n}`;
}
