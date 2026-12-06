import type { Bed } from '@/types';
import { daysBetween, toISODate } from './format';

export type BedState = 'vacant' | 'occupied' | 'ending' | 'overstay' | 'blocked';

/** Colour rules from the blueprint: green vacant, red occupied, yellow ending within N days,
 *  red + ! overstay, grey blocked. */
export function bedState(bed: Bed, endingSoonDays: number, today = toISODate()): BedState {
  if (bed.status === 'BLOCKED') return 'blocked';
  const occ = bed.occupancy;
  if (!occ) return 'vacant';
  if (!occ.plannedEndDate) return 'occupied';
  const left = daysBetween(today, occ.plannedEndDate);
  if (left < 0) return 'overstay';
  if (left <= endingSoonDays) return 'ending';
  return 'occupied';
}

export const BED_STYLES: Record<BedState, { bg: string; ring: string; label: string; text: string }> = {
  vacant: { bg: 'bg-green-500 hover:bg-green-600', ring: 'ring-green-300', label: 'Vacant', text: 'text-white' },
  occupied: { bg: 'bg-red-500 hover:bg-red-600', ring: 'ring-red-300', label: 'Occupied', text: 'text-white' },
  ending: { bg: 'bg-yellow-400 hover:bg-yellow-500', ring: 'ring-yellow-200', label: 'Stay ends soon', text: 'text-yellow-950' },
  overstay: { bg: 'bg-red-700 hover:bg-red-800', ring: 'ring-red-400', label: 'Overstay', text: 'text-white' },
  blocked: { bg: 'bg-slate-400 hover:bg-slate-500', ring: 'ring-slate-200', label: 'Blocked', text: 'text-white' },
};
