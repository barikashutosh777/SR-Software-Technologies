import { http } from '@/lib/http';
import type { Expense, IncomeExpenseRow } from '@/types';

export const expensesApi = {
  list: (params: { from?: string; to?: string; category?: string; q?: string }) => http.get<Expense[]>('/expenses', { params }).then((r) => r.data),
  categories: () => http.get<string[]>('/expenses/categories').then((r) => r.data),
  save: (e: Partial<Expense>) => (e.id ? http.put<Expense>(`/expenses/${e.id}`, e) : http.post<Expense>('/expenses', e)).then((r) => r.data),
  remove: (id: string, reason: string) => http.delete(`/expenses/${id}`, { data: { reason } }),
  incomeVsExpense: (months = 6) => http.get<IncomeExpenseRow[]>('/reports/income-expense', { params: { months } }).then((r) => r.data),
};
