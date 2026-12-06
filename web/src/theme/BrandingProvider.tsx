import { useEffect } from 'react';
import { hexToRgbTriplet, safeImageUrl, shade } from '@/lib/security';
import type { Branding } from '@/types';
import { env } from '@/config/env';

const DEFAULT: Branding = { primaryColor: '#1E3A8A', secondaryColor: '#2563EB' };

/** Applies an institution's colours as CSS variables, sets the tab title and favicon.
 *  Values are validated, so a bad value from the API can never inject CSS. */
export function applyBranding(b?: Branding | null, name?: string) {
  const br = b ?? DEFAULT;
  const root = document.documentElement.style;
  root.setProperty('--brand', hexToRgbTriplet(br.primaryColor));
  root.setProperty('--brand-dark', hexToRgbTriplet(shade(br.primaryColor, -0.25)));
  root.setProperty('--brand-light', hexToRgbTriplet(shade(br.primaryColor, 0.88)));
  root.setProperty('--accent', hexToRgbTriplet(br.secondaryColor, '37 99 235'));
  document.title = name ? `${name} | ${env.appName}` : env.appName;
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  const logo = safeImageUrl(br.logoUrl);
  if (link) link.href = logo ?? '/favicon.svg';
}

export function useBranding(b?: Branding | null, name?: string) {
  useEffect(() => { applyBranding(b, name); }, [b, name]);
}
