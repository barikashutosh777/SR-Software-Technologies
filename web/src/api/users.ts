import { http } from '@/lib/http';
import type { AuditLog, Page, Role, User } from '@/types';

export const usersApi = {
  list: () => http.get<User[]>('/users').then((r) => r.data),
  /** Creates the login and returns a one-time activation link (they verify their mobile by SMS and set a password). */
  invite: (body: { name: string; email: string; phone: string; roles: Role[] }) => http.post<User & { inviteLink: string }>('/users', body).then((r) => r.data),
  update: (id: string, body: { roles: Role[]; status: User['status'] }) => http.put<User>(`/users/${id}`, body).then((r) => r.data),
  /** New activation link (not yet activated) or password-reset link (active user). */
  link: (id: string) => http.post<{ link: string }>(`/users/${id}/link`).then((r) => r.data),
  remove: (id: string) => http.delete(`/users/${id}`),
};

export const auditApi = {
  list: (params: { entity?: string; q?: string; page?: number; size?: number }) => http.get<Page<AuditLog>>('/audit-logs', { params }).then((r) => r.data),
};


export const dataApi = {
  /** Full export of the institution's data (DPDP: the institution owns its data). */
  exportAll: () => http.get<Record<string, unknown>>('/institution/export').then((r) => r.data),
};
