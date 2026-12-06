import { http } from '@/lib/http';
import type { AttendanceOverview, ClassDailyReport, StudentAttendanceRow, StudentAttendanceStatus, StudentAttendanceSummaryRow } from '@/types';

export const studentAttendanceApi = {
  day: (params: { classId: string; sectionId?: string; date: string }) => http.get<StudentAttendanceRow[]>('/student-attendance', { params }).then((r) => r.data),
  save: (body: { classId: string; sectionId?: string; date: string; rows: { studentId: string; status: StudentAttendanceStatus | null }[] }) => http.put('/student-attendance', body),
  /** One card per class / section for a date, with the list of absentees. */
  overview: (date: string) => http.get<AttendanceOverview>('/student-attendance/overview', { params: { date } }).then((r) => r.data),
  /** Day-by-day numbers for one class (and section) in a month + per-student totals. */
  dailyReport: (params: { classId: string; sectionId?: string; month: string }) => http.get<ClassDailyReport>('/student-attendance/daily-report', { params }).then((r) => r.data),
  summary: (params: { classId: string; month: string }) => http.get<StudentAttendanceSummaryRow[]>('/student-attendance/summary', { params }).then((r) => r.data),
  student: (studentId: string) => http.get<{ percent: number; present: number; absent: number; marked: number; recent: { date: string; status: StudentAttendanceStatus }[] }>(`/students/${studentId}/attendance`).then((r) => r.data),
};
