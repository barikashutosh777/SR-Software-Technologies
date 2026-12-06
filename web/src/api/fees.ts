import { http } from '@/lib/http';
import type { ChargePreview, FeeCharge, FeeHead, FeeStructure } from '@/types';

export interface GenerateInput { classId: string | 'ALL'; feeHeadIds: string[]; periodLabel: string; dueDate: string }
export interface AdhocChargeInput { studentIds: string[]; feeHeadId: string; amount: number; description: string; dueDate: string }

export const feesApi = {
  heads: () => http.get<FeeHead[]>('/fee-heads').then((r) => r.data),
  saveHead: (h: Partial<FeeHead>) => (h.id ? http.put<FeeHead>(`/fee-heads/${h.id}`, h) : http.post<FeeHead>('/fee-heads', h)).then((r) => r.data),
  deleteHead: (id: string) => http.delete(`/fee-heads/${id}`),

  structures: () => http.get<FeeStructure[]>('/fee-structures').then((r) => r.data),
  saveStructure: (s: Partial<FeeStructure>) => (s.id ? http.put<FeeStructure>(`/fee-structures/${s.id}`, s) : http.post<FeeStructure>('/fee-structures', s)).then((r) => r.data),
  deleteStructure: (id: string) => http.delete(`/fee-structures/${id}`),

  preview: (body: GenerateInput) => http.post<ChargePreview>('/fee-charges/generate', body, { params: { preview: true } }).then((r) => r.data),
  generate: (body: GenerateInput) => http.post<{ created: number }>('/fee-charges/generate', body, { params: { preview: false } }).then((r) => r.data),
  addCharge: (body: AdhocChargeInput) => http.post<FeeCharge[]>('/fee-charges', body).then((r) => r.data),
  cancelCharge: (id: string, reason: string) => http.patch<FeeCharge>(`/fee-charges/${id}/cancel`, { reason }).then((r) => r.data),
  addDiscount: (id: string, amount: number, reason: string) => http.patch<FeeCharge>(`/fee-charges/${id}/discount`, { amount, reason }).then((r) => r.data),
};
