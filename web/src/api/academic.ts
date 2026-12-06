import { http } from '@/lib/http';
import type { AcademicYear, ClassCourse, Section, Subject } from '@/types';

export const academicApi = {
  years: () => http.get<AcademicYear[]>('/academic-years').then((r) => r.data),
  saveYear: (y: Partial<AcademicYear>) => (y.id ? http.put<AcademicYear>(`/academic-years/${y.id}`, y) : http.post<AcademicYear>('/academic-years', y)).then((r) => r.data),
  deleteYear: (id: string) => http.delete(`/academic-years/${id}`),

  classes: () => http.get<ClassCourse[]>('/classes').then((r) => r.data),
  saveClass: (c: Partial<ClassCourse>) => (c.id ? http.put<ClassCourse>(`/classes/${c.id}`, c) : http.post<ClassCourse>('/classes', c)).then((r) => r.data),
  deleteClass: (id: string) => http.delete(`/classes/${id}`),
  addSection: (classId: string, name: string) => http.post<Section>(`/classes/${classId}/sections`, { name }).then((r) => r.data),
  deleteSection: (classId: string, sectionId: string) => http.delete(`/classes/${classId}/sections/${sectionId}`),

  subjects: () => http.get<Subject[]>('/subjects').then((r) => r.data),
  saveSubject: (s: Partial<Subject>) => (s.id ? http.put<Subject>(`/subjects/${s.id}`, s) : http.post<Subject>('/subjects', s)).then((r) => r.data),
  deleteSubject: (id: string) => http.delete(`/subjects/${id}`),
};
