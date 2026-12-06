import { http } from '@/lib/http';
import type { Page, Payment, PaymentMode } from '@/types';

export interface PaymentInput {
  studentId: string; amount: number; mode: PaymentMode; referenceNo?: string; payerName?: string; paidOn: string; remarks?: string;
  allocation: 'AUTO' | 'MANUAL'; allocations?: { chargeId: string; amount: number }[];
  /** Random UUID per form submit so a double click never records the payment twice. */
  idempotencyKey: string;
}
export interface PaymentQuery { studentId?: string; from?: string; to?: string; mode?: string; status?: string; q?: string; page?: number; size?: number }

export const paymentsApi = {
  list: (q: PaymentQuery) => http.get<Page<Payment>>('/payments', { params: q }).then((r) => r.data),
  get: (id: string) => http.get<Payment>(`/payments/${id}`).then((r) => r.data),
  record: ({ idempotencyKey, ...body }: PaymentInput) =>
    http.post<Payment>('/payments', body, { headers: { 'Idempotency-Key': idempotencyKey } }).then((r) => r.data),
  void: (id: string, reason: string) => http.post<Payment>(`/payments/${id}/void`, { reason }).then((r) => r.data),
  emailReceipt: (id: string) => http.post<{ message: string }>(`/payments/${id}/email-receipt`).then((r) => r.data),
};
