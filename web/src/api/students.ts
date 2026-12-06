import { http } from '@/lib/http';
import type { Page, Student, StudentLedger } from '@/types';

export interface StudentQuery { q?: string; classId?: string; status?: string; feeDue?: boolean; page?: number; size?: number }
export type StudentInput = Omit<Student, 'id' | 'admissionNo' | 'className' | 'sectionName' | 'totalDue' | 'hostelBed'> & { id?: string };

export const studentsApi = {
  list: (q: StudentQuery) => http.get<Page<Student>>('/students', { params: q }).then((r) => r.data),
  get: (id: string) => http.get<Student>(`/students/${id}`).then((r) => r.data),
  save: (s: StudentInput) => (s.id ? http.put<Student>(`/students/${s.id}`, s) : http.post<Student>('/students', s)).then((r) => r.data),
  remove: (id: string) => http.delete(`/students/${id}`),
  ledger: (id: string) => http.get<StudentLedger>(`/students/${id}/ledger`).then((r) => r.data),
  import: (rows: Record<string, string>[]) =>
    http.post<{ created: number; errors: { row: number; message: string }[] }>('/students/import', { rows }).then((r) => r.data),
  sendStatement: (id: string, channel: 'EMAIL' | 'LINK') =>
    http.post<{ link?: string; message: string }>(`/students/${id}/statement/send`, { channel }).then((r) => r.data),
  uploadPhoto: (id: string, file: File) => {
    const fd = new FormData(); fd.append('file', file);
    return http.post<{ url: string }>(`/students/${id}/photo`, fd).then((r) => r.data);
  },
};
