import { http } from '@/lib/http';
import type { Institution, Plan, PlatformDashboard, PlatformSettings, Subscription, SubscriptionEvent, Module } from '@/types';

export interface CreateInstitutionInput { name: string; type: string; city: string; ownerName: string; ownerEmail: string; ownerPhone: string; planId: string; trialDays: number }
export interface SubscriptionUpdate { planId?: string | null; modules: Module[]; validUntil: string; isTrial: boolean; maxStudents?: number | null; maxStaff?: number | null; notes?: string }

export const platformApi = {
  dashboard: () => http.get<PlatformDashboard>('/platform/dashboard').then((r) => r.data),
  institutions: (params: { q?: string; status?: string; module?: string }) => http.get<Institution[]>('/platform/institutions', { params }).then((r) => r.data),
  institution: (id: string) => http.get<Institution>(`/platform/institutions/${id}`).then((r) => r.data),
  create: (body: CreateInstitutionInput) => http.post<{ institution: Institution; inviteLink: string }>('/platform/institutions', body).then((r) => r.data),
  updateProfile: (id: string, body: Partial<Institution>) => http.put<Institution>(`/platform/institutions/${id}`, body).then((r) => r.data),
  setStatus: (id: string, status: 'ACTIVE' | 'SUSPENDED', reason: string) => http.patch<Institution>(`/platform/institutions/${id}/status`, { status, reason }).then((r) => r.data),
  updateSubscription: (id: string, body: SubscriptionUpdate) => http.put<Subscription>(`/platform/institutions/${id}/subscription`, body).then((r) => r.data),
  grantFree: (id: string, months: number, note: string) => http.post<Institution>(`/platform/institutions/${id}/free-period`, { months, note }).then((r) => r.data),
  recordPayment: (id: string, body: { amount: number; months: number; paidOn: string; mode: string; reference?: string; note?: string }) =>
    http.post<Institution>(`/platform/institutions/${id}/subscription-payment`, body).then((r) => r.data),
  history: (id: string) => http.get<SubscriptionEvent[]>(`/platform/institutions/${id}/history`).then((r) => r.data),
  resetOwnerPassword: (id: string) => http.post<{ link: string; message: string }>(`/platform/institutions/${id}/reset-owner-password`).then((r) => r.data),
  exportInstitution: (id: string) => http.get<Record<string, unknown>>(`/platform/institutions/${id}/export`).then((r) => r.data),

  plans: () => http.get<Plan[]>('/platform/plans').then((r) => r.data),
  savePlan: (p: Partial<Plan>) => (p.id ? http.put<Plan>(`/platform/plans/${p.id}`, p) : http.post<Plan>('/platform/plans', p)).then((r) => r.data),
  deletePlan: (id: string) => http.delete(`/platform/plans/${id}`),

  settings: () => http.get<PlatformSettings>('/platform/settings').then((r) => r.data),
  saveSettings: (s: PlatformSettings) => http.put<PlatformSettings>('/platform/settings', s).then((r) => r.data),
};

/** The company's own team (SR Software Technologies). Super admins only. */
export const teamApi = {
  list: () => http.get<import('@/types').TeamMember[]>('/platform/team').then((r) => r.data),
  add: (b: { name: string; email: string; phone: string; role: string }) =>
    http.post<{ member: import('@/types').TeamMember; inviteLink: string; message: string }>('/platform/team', b).then((r) => r.data),
  update: (id: string, b: { name?: string; phone?: string; role?: string; status?: string }) => http.put<import('@/types').TeamMember>(`/platform/team/${id}`, b).then((r) => r.data),
  remove: (id: string) => http.delete(`/platform/team/${id}`),
  link: (id: string) => http.post<{ link: string; message: string }>(`/platform/team/${id}/link`).then((r) => r.data),
};
