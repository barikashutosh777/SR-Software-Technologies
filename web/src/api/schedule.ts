import { http } from '@/lib/http';
import type { ClassSession, Holiday, SessionAttendance, SessionOverrideInput, StudentAttendanceStatus, TimetableSlot, TrackSheet } from '@/types';

export const scheduleApi = {
  holidays: (params: { from?: string; to?: string } = {}) => http.get<Holiday[]>('/holidays', { params }).then((r) => r.data),
  saveHoliday: (h: Partial<Holiday>) => (h.id ? http.put<Holiday>(`/holidays/${h.id}`, h) : http.post<Holiday>('/holidays', h)).then((r) => r.data),
  deleteHoliday: (id: string) => http.delete(`/holidays/${id}`),

  timetable: (params: { classId?: string; staffId?: string } = {}) => http.get<TimetableSlot[]>('/timetable', { params }).then((r) => r.data),
  saveSlot: (s: Partial<TimetableSlot>) => (s.id ? http.put<TimetableSlot>(`/timetable/${s.id}`, s) : http.post<TimetableSlot>('/timetable', s)).then((r) => r.data),
  deleteSlot: (id: string) => http.delete(`/timetable/${id}`),

  /** Real dated sessions (weekly timetable + per-date changes + holidays) for a date range. */
  sessions: (params: { from: string; to: string; classId?: string; staffId?: string; mine?: boolean }) => http.get<ClassSession[]>('/sessions', { params }).then((r) => r.data),
  override: (body: SessionOverrideInput) => http.post<ClassSession>('/sessions/overrides', body).then((r) => r.data),
  removeOverride: (id: string) => http.delete(`/sessions/overrides/${id}`),
  sessionAttendance: (key: string) => http.get<SessionAttendance>(`/sessions/${encodeURIComponent(key)}/attendance`).then((r) => r.data),
  saveSessionAttendance: (key: string, body: { startedAt: string; rows: { studentId: string; status: StudentAttendanceStatus | null }[] }) => http.put(`/sessions/${encodeURIComponent(key)}/attendance`, body).then((r) => r.data),
};

export const trackSheetApi = {
  get: (params: { type: 'STAFF' | 'STUDENT'; from: string; to: string; classId?: string }) => http.get<TrackSheet>('/attendance/track-sheet', { params }).then((r) => r.data),
};
