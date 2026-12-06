import { http } from '@/lib/http';
import type { CollectionReport, DashboardStats, DefaulterRow, Insights, InsightPeriod } from '@/types';

export const reportsApi = {
  dashboard: () => http.get<DashboardStats>('/reports/dashboard').then((r) => r.data),
  defaulters: (params: { classId?: string; minDue?: number }) => http.get<DefaulterRow[]>('/reports/defaulters', { params }).then((r) => r.data),
  collections: (params: { from: string; to: string }) => http.get<CollectionReport>('/reports/collections', { params }).then((r) => r.data),
  sendReminders: (studentIds: string[]) => http.post<{ sent: number }>('/reports/defaulters/remind', { studentIds }).then((r) => r.data),
};

export const insightsApi = {
  get: (q: { period: InsightPeriod; date: string; classId?: string }) => http.get<Insights>('/insights', { params: q }).then((r) => r.data),
};
