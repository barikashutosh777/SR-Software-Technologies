import { P } from './permissions';

/** Sellable product modules. The app owner (SR Software Technologies) switches these on per institution. */
export const MODULES = ['STUDENTS', 'FEES', 'STAFF', 'PAYROLL', 'HOSTEL', 'EXPENSES'] as const;
export type Module = (typeof MODULES)[number];

export const MODULE_INFO: Record<Module, { label: string; description: string; requires: Module[] }> = {
  STUDENTS: { label: 'Student management', description: 'Students, guardians, classes, sections, student attendance', requires: [] },
  FEES: { label: 'Fees & payments', description: 'Fee structures, charges, payment recording, receipts, statements, defaulters', requires: ['STUDENTS'] },
  STAFF: { label: 'Staff & teachers', description: 'Teacher/staff records, staff attendance, leave management, self-service', requires: [] },
  PAYROLL: { label: 'Salary & payroll', description: 'Salary structures, monthly payroll, payslips, salary history', requires: ['STAFF'] },
  HOSTEL: { label: 'Hostel management', description: 'Multiple hostels, rooms, beds, allocations, colour-coded bed map', requires: ['STUDENTS'] },
  EXPENSES: { label: 'Expenses & accounts', description: 'Expense book, income vs expense, profit view', requires: [] },
};

/** Adds required modules automatically (e.g. Hostel needs Students). */
export function withDependencies(mods: Module[]): Module[] {
  const set = new Set<Module>(mods);
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of [...set]) for (const r of MODULE_INFO[m].requires) if (!set.has(r)) { set.add(r); changed = true; }
  }
  return MODULES.filter((m) => set.has(m));
}

/** Which module a permission belongs to. Permissions of disabled modules are removed from users. */
export const PERMISSION_MODULE: Partial<Record<string, Module>> = {
  [P.STUDENT_VIEW]: 'STUDENTS', [P.STUDENT_EDIT]: 'STUDENTS', [P.STUDENT_DELETE]: 'STUDENTS', [P.STUDENT_ATTENDANCE]: 'STUDENTS', [P.EXAM_MANAGE]: 'STUDENTS', [P.ACADEMIC_MANAGE]: 'STUDENTS',
  [P.REPORT_VIEW]: 'FEES', [P.FEE_SETUP]: 'FEES', [P.FEE_CHARGE_CREATE]: 'FEES', [P.FEE_CHARGE_CANCEL]: 'FEES', [P.FEE_GENERATE]: 'FEES', [P.PAYMENT_VIEW]: 'FEES', [P.PAYMENT_RECORD]: 'FEES', [P.PAYMENT_VOID]: 'FEES',
  [P.STAFF_VIEW]: 'STAFF', [P.STAFF_MANAGE]: 'STAFF', [P.STAFF_ATTENDANCE]: 'STAFF', [P.LEAVE_APPROVE]: 'STAFF', [P.SELF_SERVICE]: 'STAFF',
  [P.PAYROLL_VIEW]: 'PAYROLL', [P.PAYROLL_MANAGE]: 'PAYROLL',
  [P.HOSTEL_VIEW]: 'HOSTEL', [P.HOSTEL_MANAGE]: 'HOSTEL', [P.HOSTEL_ALLOCATE]: 'HOSTEL',
  [P.EXPENSE_VIEW]: 'EXPENSES', [P.EXPENSE_MANAGE]: 'EXPENSES',
};
