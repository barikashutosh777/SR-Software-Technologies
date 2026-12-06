import { http } from '@/lib/http';
import type { AttendanceRequest, LeaveRequest, LeaveType, MyWorkspace, StaffAttendanceStatus } from '@/types';

/** Employee self-service: every staff member's own data only. */
export const meApi = {
  workspace: (month: string) => http.get<MyWorkspace>('/me/workspace', { params: { month } }).then((r) => r.data),
  checkIn: () => http.post('/me/attendance/check-in').then((r) => r.data),
  checkOut: () => http.post('/me/attendance/check-out').then((r) => r.data),
  applyLeave: (body: { type: LeaveType; fromDate: string; toDate: string; reason: string }) => http.post<LeaveRequest>('/me/leaves', body).then((r) => r.data),
  cancelLeave: (id: string) => http.post(`/me/leaves/${id}/cancel`),
  requestCorrection: (body: { date: string; requestedStatus: StaffAttendanceStatus; checkIn?: string; checkOut?: string; reason: string }) => http.post<AttendanceRequest>('/me/attendance-requests', body).then((r) => r.data),
  cancelRequest: (id: string) => http.post(`/me/attendance-requests/${id}/cancel`),
};
