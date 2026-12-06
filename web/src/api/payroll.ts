import { http } from '@/lib/http';
import type { Payslip, PayrollSummary, PaymentMode } from '@/types';

export const payrollApi = {
  month: (month: string) => http.get<PayrollSummary>('/payroll', { params: { month } }).then((r) => r.data),
  generate: (month: string) => http.post<PayrollSummary>('/payroll/generate', { month }).then((r) => r.data),
  adjust: (id: string, body: { bonus: number; advanceDeduction: number; remarks?: string }) => http.patch<Payslip>(`/payroll/payslips/${id}`, body).then((r) => r.data),
  finalize: (month: string) => http.post<PayrollSummary>('/payroll/finalize', { month }).then((r) => r.data),
  markPaid: (ids: string[], body: { paidOn: string; mode: PaymentMode; reference?: string }) => http.post<{ updated: number }>('/payroll/mark-paid', { ids, ...body }).then((r) => r.data),
  payslip: (id: string) => http.get<Payslip>(`/payroll/payslips/${id}`).then((r) => r.data),
  history: (staffId: string) => http.get<Payslip[]>(`/staff/${staffId}/payslips`).then((r) => r.data),
};
