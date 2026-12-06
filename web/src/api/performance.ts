import { http } from '@/lib/http';
import type { Assessment, AssessmentResults, StudentPerformance, StudentRating, RatingCriterion } from '@/types';

export interface ResultInput { studentId: string; marks: number | null; absent: boolean; remark?: string }

export const examsApi = {
  list: (q: { classId?: string; subjectId?: string; from?: string; to?: string } = {}) => http.get<Assessment[]>('/assessments', { params: q }).then((r) => r.data),
  save: (a: Partial<Assessment>) => (a.id ? http.put<Assessment>(`/assessments/${a.id}`, a) : http.post<Assessment>('/assessments', a)).then((r) => r.data),
  remove: (id: string) => http.delete(`/assessments/${id}`),
  results: (id: string) => http.get<AssessmentResults>(`/assessments/${id}/results`).then((r) => r.data),
  saveResults: (id: string, rows: ResultInput[]) => http.put<AssessmentResults>(`/assessments/${id}/results`, { rows }).then((r) => r.data),
};

export const performanceApi = {
  get: (studentId: string) => http.get<StudentPerformance>(`/students/${studentId}/performance`).then((r) => r.data),
  rate: (studentId: string, body: { period: string; scores: Record<RatingCriterion, number>; comment?: string }) => http.post<StudentRating>(`/students/${studentId}/ratings`, body).then((r) => r.data),
  removeRating: (studentId: string, id: string) => http.delete(`/students/${studentId}/ratings/${id}`),
};
