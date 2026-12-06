import { http } from '@/lib/http';
import type { Bed, Hostel, HostelAllocation, OccupancyMap, Room, WardenContact } from '@/types';

export interface BulkRoomsInput { floorFrom: number; floorTo: number; roomsPerFloor: number; startNumber: number; bedsPerRoom: number; bedLabels: 'LETTERS' | 'NUMBERS'; roomType: Room['roomType']; monthlyRent: number }
export interface AllocateInput { studentId: string; bedId: string; startDate: string; plannedEndDate?: string | null; monthlyRent: number; deposit: number; remarks?: string }

export const hostelApi = {
  hostels: () => http.get<Hostel[]>('/hostels').then((r) => r.data),
  /** Warden contacts for every active hostel. Open to every logged-in user of the institution. */
  wardens: () => http.get<WardenContact[]>('/hostels/wardens').then((r) => r.data),
  saveHostel: (h: Partial<Hostel>) => (h.id ? http.put<Hostel>(`/hostels/${h.id}`, h) : http.post<Hostel>('/hostels', h)).then((r) => r.data),
  deleteHostel: (id: string) => http.delete(`/hostels/${id}`),

  rooms: (hostelId: string) => http.get<Room[]>(`/hostels/${hostelId}/rooms`).then((r) => r.data),
  saveRoom: (hostelId: string, r: Partial<Room>) => (r.id ? http.put<Room>(`/hostels/${hostelId}/rooms/${r.id}`, r) : http.post<Room>(`/hostels/${hostelId}/rooms`, r)).then((x) => x.data),
  deleteRoom: (hostelId: string, roomId: string) => http.delete(`/hostels/${hostelId}/rooms/${roomId}`),
  bulkRooms: (hostelId: string, body: BulkRoomsInput) => http.post<{ created: number }>(`/hostels/${hostelId}/rooms/bulk`, body).then((r) => r.data),

  addBed: (roomId: string, label: string) => http.post<Bed>(`/rooms/${roomId}/beds`, { label }).then((r) => r.data),
  updateBed: (roomId: string, bed: Partial<Bed>) => http.put<Bed>(`/rooms/${roomId}/beds/${bed.id}`, bed).then((r) => r.data),
  deleteBed: (roomId: string, bedId: string) => http.delete(`/rooms/${roomId}/beds/${bedId}`),

  occupancy: (hostelId: string, floor?: number) => http.get<OccupancyMap>(`/hostels/${hostelId}/occupancy-map`, { params: { floor } }).then((r) => r.data),
  allocations: (params: { status?: string; hostelId?: string; q?: string }) => http.get<HostelAllocation[]>('/hostel-allocations', { params }).then((r) => r.data),
  allocate: (body: AllocateInput) => http.post<HostelAllocation>('/hostel-allocations', body).then((r) => r.data),
  transfer: (id: string, body: { newBedId: string; transferDate: string; monthlyRent: number }) => http.post<HostelAllocation>(`/hostel-allocations/${id}/transfer`, body).then((r) => r.data),
  extend: (id: string, plannedEndDate: string) => http.post<HostelAllocation>(`/hostel-allocations/${id}/extend`, { plannedEndDate }).then((r) => r.data),
  vacate: (id: string, body: { actualEndDate: string; refundDeposit: boolean; remarks?: string }) => http.post<HostelAllocation>(`/hostel-allocations/${id}/vacate`, body).then((r) => r.data),
  cancel: (id: string, reason: string) => http.post<HostelAllocation>(`/hostel-allocations/${id}/cancel`, { reason }).then((r) => r.data),
  studentAllocations: (studentId: string) => http.get<HostelAllocation[]>(`/students/${studentId}/hostel-allocations`).then((r) => r.data),
};
