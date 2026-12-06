import { http } from '@/lib/http';
import type { AttendanceRequest, LeaveRequest, Staff, StaffAttendanceRow, StaffAttendanceStatus, StaffMonthSummary, TeacherAssignment, Role } from '@/types';

export const staffApi = {
  list: (params?: { status?: string }) => http.get<Staff[]>('/staff', { params }).then((r) => r.data),
  get: (id: string) => http.get<Staff>(`/staff/${id}`).then((r) => r.data),
  save: (s: Partial<Staff>) => (s.id ? http.put<Staff>(`/staff/${s.id}`, s) : http.post<Staff>('/staff', s)).then((r) => r.data),
  remove: (id: string) => http.delete(`/staff/${id}`),
  invite: (id: string, roles: Role[]) => http.post<{ message: string; link?: string }>(`/staff/${id}/invite`, { roles }).then((r) => r.data),
  addAssignment: (id: string, a: Omit<TeacherAssignment, 'id'>) => http.post<Staff>(`/staff/${id}/assignments`, a).then((r) => r.data),
  removeAssignment: (id: string, aid: string) => http.delete(`/staff/${id}/assignments/${aid}`),

  attendance: (date: string) => http.get<StaffAttendanceRow[]>('/staff-attendance', { params: { date } }).then((r) => r.data),
  saveAttendance: (date: string, rows: { staffId: string; status: StaffAttendanceStatus | null; checkIn?: string | null; checkOut?: string | null; note?: string }[]) => http.put('/staff-attendance', { date, rows }),
  requests: (params: { status?: string }) => http.get<AttendanceRequest[]>('/attendance-requests', { params }).then((r) => r.data),
  decideRequest: (id: string, status: 'APPROVED' | 'REJECTED', note?: string) => http.post<AttendanceRequest>(`/attendance-requests/${id}/decision`, { status, note }).then((r) => r.data),
  monthSummary: (month: string) => http.get<StaffMonthSummary[]>('/staff-attendance/summary', { params: { month } }).then((r) => r.data),

  leaves: (params: { status?: string }) => http.get<LeaveRequest[]>('/leaves', { params }).then((r) => r.data),
  decideLeave: (id: string, status: 'APPROVED' | 'REJECTED', note?: string) => http.post<LeaveRequest>(`/leaves/${id}/decision`, { status, note }).then((r) => r.data),
};
