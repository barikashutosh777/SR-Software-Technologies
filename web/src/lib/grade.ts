/** Grade bands used across tests and report cards. Change here to change everywhere. */
export const GRADE_BANDS: [number, string][] = [[90, 'A+'], [80, 'A'], [70, 'B+'], [60, 'B'], [50, 'C'], [35, 'D'], [0, 'F']];
export const gradeOf = (p: number | null | undefined) => (p === null || p === undefined ? '-' : GRADE_BANDS.find(([min]) => p >= min)![1]);
export const gradeTone = (g: string): 'green' | 'blue' | 'yellow' | 'red' | 'slate' => (g === 'A+' || g === 'A' ? 'green' : g === 'B+' || g === 'B' ? 'blue' : g === 'C' || g === 'D' ? 'yellow' : g === 'F' ? 'red' : 'slate');
export const pctTone = (p: number | null | undefined) => (p === null || p === undefined ? 'text-slate-400' : p >= 75 ? 'text-green-600' : p >= 50 ? 'text-amber-600' : 'text-red-600');
