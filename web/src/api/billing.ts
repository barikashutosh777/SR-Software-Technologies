import { http } from '@/lib/http';
import type { BillingInfo, BillingQuote, BillingRequest, SiteContent, Institution } from '@/types';

export interface QuoteInput { planId: string; cycle: 'MONTHLY' | 'YEARLY'; periods: number; offerCode?: string }
export interface PaymentSubmit extends QuoteInput { mode: BillingRequest['mode']; reference: string; paidOn: string; payerName: string; note?: string }

/** Institution side: pay the app owner for the subscription. */
export const billingApi = {
  info: () => http.get<BillingInfo>('/billing').then((r) => r.data),
  quote: (q: QuoteInput) => http.post<BillingQuote>('/billing/quote', q).then((r) => r.data),
  submit: (p: PaymentSubmit) => http.post<BillingRequest>('/billing/requests', p).then((r) => r.data),
  cancel: (id: string) => http.post(`/billing/requests/${id}/cancel`),
};

/** App owner side. */
export const ownerApi = {
  site: () => http.get<SiteContent>('/platform/site').then((r) => r.data),
  saveSite: (s: SiteContent) => http.put<SiteContent>('/platform/site', s).then((r) => r.data),
  payments: (status?: string) => http.get<BillingRequest[]>('/platform/billing', { params: { status } }).then((r) => r.data),
  approve: (id: string, note?: string) => http.post<BillingRequest>(`/platform/billing/${id}/approve`, { note }).then((r) => r.data),
  reject: (id: string, note: string) => http.post<BillingRequest>(`/platform/billing/${id}/reject`, { note }).then((r) => r.data),
  extendTrial: (id: string, days: number, note?: string) => http.post<Institution>(`/platform/institutions/${id}/extend-trial`, { days, note }).then((r) => r.data),
};
