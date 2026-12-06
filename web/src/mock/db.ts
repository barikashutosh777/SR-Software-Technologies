 
/**
 * DEMO ONLY. In-browser fake database used when VITE_USE_MOCK=true so the UI can be explored
 * without the Spring Boot API. Loaded as a separate lazy chunk and never used in production builds
 * with VITE_USE_MOCK=false.
 */
import type {
  AcademicYear, AuditLog, Bed, ClassCourse, Expense, FeeCharge, FeeHead, FeeStructure, Hostel, HostelAllocation,
  Institution, LeaveRequest, Payment, Payslip, Plan, PlatformSettings, Role, Room, Staff, StaffAttendanceStatus, Student,
  StudentAttendanceStatus, Subject, SubscriptionEvent, User, Module, Holiday, AttendanceRequest, OverrideType, Assessment, StudentRating, HostelWarden, SiteContent, BillingRequest,
} from '@/types';
import { MODULES } from '@/lib/modules';
import { P } from '@/lib/permissions';
import { toISODate } from '@/lib/format';

type T<X> = X & { iid: string };
export type MockUser = Omit<User, 'institution'> & { password: string; iid: string | null; failed: number; lockedUntil?: number };
export type MockRoom = Omit<Room, 'beds'> & { iid: string };
export type MockBed = Omit<Bed, 'occupancy'> & { iid: string };
export type MockCharge = T<FeeCharge> & { allocationId?: string | null };

export interface DB {
  version: number;
  institutions: Institution[];
  users: MockUser[];
  years: T<AcademicYear>[];
  classes: T<ClassCourse>[];
  subjects: T<Subject>[];
  students: T<Student>[];
  staff: T<Staff>[];
  staffAttendance: { iid: string; staffId: string; date: string; status: StaffAttendanceStatus; checkIn?: string | null; checkOut?: string | null; source: 'ADMIN' | 'SELF' | 'LEAVE' | 'REQUEST' | 'HOLIDAY'; note?: string; markedBy?: string; markedAt?: string }[];
  holidays: T<Holiday>[];
  timetable: { id: string; iid: string; classId: string; sectionId?: string | null; subjectId?: string | null; staffId?: string | null; dayOfWeek: number; startTime: string; endTime: string; room?: string; effectiveFrom?: string | null; effectiveTo?: string | null }[];
  overrides: { id: string; iid: string; type: OverrideType; date: string; slotId?: string | null; classId: string; sectionId?: string | null; subjectId?: string | null; staffId?: string | null; startTime: string; endTime: string; room?: string; note?: string; createdBy: string; createdAt: string }[];
  sessionAttendance: { iid: string; key: string; date: string; studentId: string; status: StudentAttendanceStatus }[];
  sessionLogs: { iid: string; key: string; date: string; startedAt: string; by: string; lateMinutes: number; present: number; total: number; savedAt: string }[];
  attendanceRequests: T<AttendanceRequest>[];
  assessments: T<Omit<Assessment, 'className' | 'sectionName' | 'subjectName' | 'stats'>>[];
  results: { iid: string; assessmentId: string; studentId: string; marks: number | null; absent: boolean; remark?: string; updatedBy?: string; updatedAt?: string }[];
  ratings: T<StudentRating>[];
  site: SiteContent;
  billing: BillingRequest[];
  leaves: T<LeaveRequest>[];
  payslips: T<Payslip>[];
  studentAttendance: { iid: string; classId: string; studentId: string; date: string; status: StudentAttendanceStatus; markedBy?: string; markedAt?: string }[];
  expenses: T<Expense>[];
  plans: Plan[];
  platform: PlatformSettings;
  subEvents: SubscriptionEvent[];
  feeHeads: T<FeeHead>[];
  structures: T<FeeStructure>[];
  charges: MockCharge[];
  payments: T<Payment>[];
  hostels: T<Hostel>[];
  rooms: MockRoom[];
  beds: MockBed[];
  allocations: T<HostelAllocation>[];
  audit: T<AuditLog>[];
  resetTokens: Record<string, string>;
  seq: Record<string, number>;
}

const KEY = 'th_mock_db_v9';
let counter = 1000;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const ALL_PERMS = Object.values(P).filter((p) => !p.startsWith('PLATFORM_'));
export const ROLE_PERMS: Record<Role, string[]> = {
  SUPER_ADMIN: [P.PLATFORM_VIEW, P.PLATFORM_SUPPORT, P.PLATFORM_BILLING, P.PLATFORM_ADMIN, P.PLATFORM_TEAM],
  COMPANY_ADMIN: [P.PLATFORM_VIEW, P.PLATFORM_SUPPORT, P.PLATFORM_BILLING, P.PLATFORM_ADMIN],
  COMPANY_SUPPORT: [P.PLATFORM_VIEW, P.PLATFORM_SUPPORT],
  COMPANY_ACCOUNTS: [P.PLATFORM_VIEW, P.PLATFORM_BILLING],
  INSTITUTION_ADMIN: ALL_PERMS,
  ACCOUNTANT: [P.DASHBOARD_VIEW, P.STUDENT_VIEW, P.FEE_SETUP, P.FEE_CHARGE_CREATE, P.FEE_CHARGE_CANCEL, P.FEE_GENERATE, P.PAYMENT_VIEW, P.PAYMENT_RECORD, P.PAYMENT_VOID, P.REPORT_VIEW, P.PAYROLL_VIEW, P.PAYROLL_MANAGE, P.EXPENSE_VIEW, P.EXPENSE_MANAGE, P.STAFF_VIEW, P.SELF_SERVICE],
  TEACHER: [P.DASHBOARD_VIEW, P.STUDENT_VIEW, P.STUDENT_EDIT, P.STUDENT_ATTENDANCE, P.EXAM_MANAGE, P.STAFF_VIEW, P.FEE_CHARGE_CREATE, P.PAYMENT_VIEW, P.HOSTEL_VIEW, P.SELF_SERVICE],
  WARDEN: [P.DASHBOARD_VIEW, P.STUDENT_VIEW, P.HOSTEL_VIEW, P.HOSTEL_ALLOCATE, P.PAYMENT_VIEW, P.SELF_SERVICE],
  STAFF: [P.SELF_SERVICE],
};

export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monthLabel = (d: Date) => d.toLocaleString('en-IN', { month: 'short', year: 'numeric' });
const periodKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Ananya', 'Diya', 'Ishaan', 'Kabir', 'Saanvi', 'Priya', 'Rohan', 'Sneha', 'Arjun', 'Meera', 'Rahul', 'Pooja', 'Siddharth', 'Kavya', 'Nikhil', 'Riya', 'Aniket', 'Tanvi', 'Manish', 'Swati', 'Deepak', 'Sonali', 'Subham', 'Smruti', 'Bikash', 'Lipsa', 'Ankit', 'Jyoti', 'Pratik', 'Sushree', 'Abhishek', 'Ritika', 'Satyam'];
const LAST = ['Sharma', 'Patnaik', 'Mohanty', 'Das', 'Mishra', 'Sahoo', 'Nayak', 'Rath', 'Panda', 'Behera', 'Swain', 'Pradhan', 'Jena', 'Rout', 'Tripathy', 'Verma'];

export function seed(): DB {
  const today = new Date();
  const db: DB = {
    version: 10, institutions: [], users: [], years: [], classes: [], subjects: [], students: [], staff: [], staffAttendance: [], leaves: [], payslips: [],
    holidays: [], timetable: [], overrides: [], sessionAttendance: [], sessionLogs: [], attendanceRequests: [], assessments: [], results: [], ratings: [], billing: [], site: defaultSite(),
    studentAttendance: [], expenses: [], plans: [], subEvents: [], feeHeads: [],
    structures: [], charges: [], payments: [], hostels: [], rooms: [], beds: [], allocations: [], audit: [], resetTokens: {}, seq: {},
    platform: {
      companyName: 'SR Software Technologies', address: 'Peenya 2nd Stage, Bengaluru, Karnataka 560058', supportEmail: 'support@example.com', supportPhone: '+91 90000 00000',
      website: '', logoUrl: null, defaultPlanId: 'plan_complete', defaultTrialDays: 30, expiryGraceDays: 0, gstPercent: 0,
      announcement: { active: true, text: 'Welcome to TuitionHub by SR Software Technologies. New: staff attendance, leave and payroll modules are now live.', level: 'info' },
    },
  };
  const ALL = [...MODULES] as Module[];
  db.plans.push(
    { id: 'plan_launch', name: 'Launch Offer (Free)', description: 'All modules free during the launch offer', modules: ALL, monthlyPrice: 0, yearlyPrice: 0, maxStudents: null, maxStaff: null, trialDays: 90, isActive: false, isDefault: false },
    { id: 'plan_complete', name: 'Complete Suite', description: 'Everything: students, fees, staff, payroll, hostel, expenses', modules: ALL, monthlyPrice: 2999, yearlyPrice: 29990, maxStudents: null, maxStaff: null, trialDays: 30, isActive: true, isDefault: true },
    { id: 'plan_student', name: 'Student & Fees', description: 'Student management with fee collection', modules: ['STUDENTS', 'FEES'], monthlyPrice: 999, yearlyPrice: 9990, maxStudents: 500, maxStaff: null, trialDays: 30, isActive: true, isDefault: false },
    { id: 'plan_staff', name: 'Staff & Payroll', description: 'Teacher/staff management, attendance, leave and salary', modules: ['STAFF', 'PAYROLL'], monthlyPrice: 799, yearlyPrice: 7990, maxStudents: null, maxStaff: 100, trialDays: 30, isActive: true, isDefault: false },
    { id: 'plan_hostel', name: 'Hostel Management', description: 'Hostels, rooms, beds and residents', modules: ['STUDENTS', 'HOSTEL'], monthlyPrice: 999, yearlyPrice: 9990, maxStudents: null, maxStaff: null, trialDays: 30, isActive: true, isDefault: false },
  );
  const yrStart = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;

  const addDaysISO = (n: number) => toISODate(addDays(today, n));
  const mkInst = (id: string, slug: string, name: string, primary: string, secondary: string, tagline: string, hostel: boolean, plan: Plan = db.plans[1]!, isTrial = false, validDays = 200): Institution => ({
    id, slug, name, type: 'COACHING', email: `office@${slug}.in`, phone: '+91 98610 12345', address: 'Plot 42, Saheed Nagar', city: 'Bhubaneswar',
    state: 'Odisha', pincode: '751007', status: 'ACTIVE', setupCompleted: true, setupStep: 6, createdAt: new Date(yrStart, 3, 1).toISOString(),
    trialEndsAt: toISODate(addDays(today, 20)),
    branding: { primaryColor: primary, secondaryColor: secondary, tagline, logoUrl: null, bannerUrl: null, receiptFooter: 'Fees once paid are non-refundable except hostel security deposit.' },
    settings: { hostelEnabled: hostel, hostelEndingSoonDays: 15, receiptPrefix: slug.slice(0, 3).toUpperCase(), teachersCanRecordPayments: false, lateFeeEnabled: false, staffSelfAttendance: true, unmarkedDaysAsPresent: false, weeklyOff: [0], defaultShift: { start: '09:00', end: '17:00', graceMinutes: 10 }, lateRule: { enabled: true, latesPerHalfDay: 3 }, attendanceRetentionMonths: 6 },
    subscription: { planId: plan.id, planName: plan.name, modules: [...plan.modules], isTrial, validUntil: addDaysISO(validDays), status: 'ACTIVE', maxStudents: plan.maxStudents ?? null, maxStaff: plan.maxStaff ?? null, notes: '' },
  });
  const inst = mkInst('inst_sunrise', 'sunrise-academy', 'Sunrise Academy', '#1E3A8A', '#F59E0B', 'Learn. Grow. Shine.', true);
  const inst2 = mkInst('inst_green', 'greenfield-coaching', 'Greenfield Coaching Centre', '#047857', '#0EA5E9', 'Small batches, big results', false, db.plans[2]!, true, 12);
  const inst3 = mkInst('inst_zenith', 'zenith-classes', 'Zenith Classes', '#7C3AED', '#F59E0B', 'Aim higher', false, db.plans[2]!, false, -5);
  const inst4 = mkInst('inst_lotus', 'lotus-hostel', 'Lotus Girls Hostel', '#BE185D', '#F59E0B', 'A safe home away from home', true, db.plans[4]!, false, 150);
  inst2.createdAt = addDays(today, -40).toISOString(); inst3.createdAt = addDays(today, -150).toISOString(); inst4.createdAt = addDays(today, -95).toISOString();
  db.institutions.push(inst, inst2, inst3, inst4);
  for (const i of db.institutions) {
    db.subEvents.push({ id: uid('sev'), institutionId: i.id, at: i.createdAt, type: 'CREATED', description: `Registered on plan ${i.subscription.planName}${i.subscription.isTrial ? ' (trial)' : ''}`, by: 'System', validUntil: i.subscription.validUntil });
    if (!i.subscription.isTrial) db.subEvents.push({ id: uid('sev'), institutionId: i.id, at: new Date(today.getTime() - 40 * 86_400_000).toISOString(), type: 'PAYMENT_RECEIVED', description: `Subscription payment received (bank transfer)`, by: 'Platform Admin', amount: (db.plans.find((p) => p.id === i.subscription.planId)?.yearlyPrice ?? 0), months: 12, validUntil: i.subscription.validUntil });
  }

  const mkUser = (id: string, iid: string | null, name: string, email: string, roles: Role[]): MockUser => ({
    id, iid, name, email, roles, permissions: [...new Set(roles.flatMap((r) => ROLE_PERMS[r]))], status: 'ACTIVE', password: 'Admin@123', failed: 0, phone: '9876543210',
  });
  db.users.push(
    mkUser('u_admin', inst.id, 'Baoun (Owner)', 'admin@sunrise.test', ['INSTITUTION_ADMIN', 'TEACHER']),
    mkUser('u_acc', inst.id, 'Rakesh Sahu', 'accounts@sunrise.test', ['ACCOUNTANT']),
    mkUser('u_teacher', inst.id, 'Anita Mishra', 'teacher@sunrise.test', ['TEACHER']),
    mkUser('u_warden', inst.id, 'Prakash Rout', 'warden@sunrise.test', ['WARDEN']),
    mkUser('u_green', inst2.id, 'Greenfield Owner', 'admin@greenfield.test', ['INSTITUTION_ADMIN']),
    mkUser('u_zenith', inst3.id, 'Zenith Owner', 'admin@zenith.test', ['INSTITUTION_ADMIN']),
    mkUser('u_lotus', inst4.id, 'Lotus Owner', 'admin@lotus.test', ['INSTITUTION_ADMIN', 'WARDEN']),
    mkUser('u_staff', inst.id, 'Manoj Behera', 'staff@sunrise.test', ['STAFF']),
    mkUser('u_super', null, 'Platform Admin', 'super@tuitionhub.test', ['SUPER_ADMIN']),
    ...companyTeam(),
  );

  for (const i of [inst, inst2, inst3, inst4]) {
    const iid = i.id;
    const feesOn = i.subscription.modules.includes('FEES');
    const year = { id: uid('yr'), iid, name: `${yrStart}-${String(yrStart + 1).slice(2)}`, startDate: `${yrStart}-04-01`, endDate: `${yrStart + 1}-03-31`, isCurrent: true };
    db.years.push(year);
    const classDefs = iid === inst.id
      ? [['Class 8', 1200], ['Class 9', 1400], ['Class 10', 1500], ['Class 11 Science', 2000], ['Class 12 Science', 2200], ['JEE Foundation', 2500]] as const
      : iid === inst4.id ? [['Residents - College', 0], ['Residents - School', 0]] as const
      : [['NEET Batch', 3000], ['Class 10 Maths', 1000]] as const;
    const heads: T<FeeHead>[] = [
      { id: uid('fh'), iid, name: 'Admission Fee', frequency: 'ONE_TIME', active: true },
      { id: uid('fh'), iid, name: 'Tuition Fee', frequency: 'MONTHLY', active: true },
      { id: uid('fh'), iid, name: 'Exam Fee', frequency: 'YEARLY', active: true },
      { id: uid('fh'), iid, name: 'Study Material', frequency: 'AD_HOC', active: true },
      { id: uid('fh'), iid, name: 'Hostel Rent', frequency: 'MONTHLY', active: true, system: true },
      { id: uid('fh'), iid, name: 'Hostel Security Deposit', frequency: 'ONE_TIME', active: true, system: true },
    ];
    db.feeHeads.push(...heads);
    const [hAdm, hTui, hExam] = heads;

    classDefs.forEach(([name, tuition], ci) => {
      const cls: T<ClassCourse> = { id: uid('cls'), iid, name, displayOrder: ci + 1, sections: [{ id: uid('sec'), name: 'A' }, { id: uid('sec'), name: 'B' }] };
      db.classes.push(cls);
      ['Mathematics', 'Physics', 'Chemistry', 'English'].forEach((s) => db.subjects.push({ id: uid('sub'), iid, name: s, classId: cls.id }));
      db.structures.push({
        id: uid('fs'), iid, name: `${name} - ${year.name}`, classId: cls.id, academicYearId: year.id,
        items: [
          { feeHeadId: hAdm!.id, amount: 2000, frequency: 'ONE_TIME', dueDay: 10 },
          { feeHeadId: hTui!.id, amount: tuition, frequency: 'MONTHLY', dueDay: 10 },
          { feeHeadId: hExam!.id, amount: 1200, frequency: 'YEARLY', dueDay: 10 },
        ],
      });
    });

    const count = iid === inst.id ? 36 : iid === inst4.id ? 10 : 6;
    const classes = db.classes.filter((c) => c.iid === iid);
    for (let k = 0; k < count; k++) {
      const cls = classes[k % classes.length]!;
      const FEMALE_FIRST = ['Ananya', 'Diya', 'Saanvi', 'Priya', 'Sneha', 'Meera', 'Pooja', 'Kavya', 'Riya', 'Tanvi', 'Swati', 'Sonali', 'Smruti', 'Lipsa', 'Jyoti', 'Sushree', 'Ritika'];
      const first = iid === inst4.id ? FEMALE_FIRST[(k * 3) % FEMALE_FIRST.length]! : FIRST[(k * 7) % FIRST.length]!; const last = LAST[(k * 5) % LAST.length]!;
      const joinMonth = k % 5 === 0 ? Math.max(3, today.getMonth() - 2) : 3;
      const join = new Date(yrStart, joinMonth, 1 + (k % 10));
      const seqKey = `adm_${iid}`; db.seq[seqKey] = (db.seq[seqKey] ?? 0) + 1;
      const female = iid === inst4.id || ['Ananya', 'Diya', 'Saanvi', 'Priya', 'Sneha', 'Meera', 'Pooja', 'Kavya', 'Riya', 'Tanvi', 'Swati', 'Sonali', 'Smruti', 'Lipsa', 'Jyoti', 'Sushree', 'Ritika'].includes(first);
      const st: T<Student> = {
        id: uid('stu'), iid, admissionNo: `${i.settings.receiptPrefix}${yrStart % 100}${String(db.seq[seqKey]).padStart(4, '0')}`,
        firstName: first, lastName: last, gender: female ? 'FEMALE' : 'MALE', dob: `${2008 + (k % 6)}-0${1 + (k % 9)}-1${k % 9}`,
        phone: `98${String(61000000 + k * 7919).slice(0, 8)}`, email: `${first.toLowerCase()}.${last.toLowerCase()}${k}@mail.test`,
        address: 'Bhubaneswar, Odisha', schoolName: k % 2 ? 'DAV Public School' : 'KV Unit-2', joinDate: toISODate(join),
        status: k === 35 ? 'LEFT' : 'ACTIVE', classId: cls.id, sectionId: cls.sections[k % 2]!.id, rollNo: String(k + 1), photoUrl: null,
        guardians: [{ id: uid('g'), relation: 'Father', name: `${['Ramesh', 'Suresh', 'Manoj', 'Prakash'][k % 4]} ${last}`, phone: `94${String(37000000 + k * 3571).slice(0, 8)}`, isPrimary: true }],
      };
      db.students.push(st);
      if (!feesOn) continue;
      const struct = db.structures.find((s) => s.classId === cls.id)!;
      const mkCharge = (head: FeeHead, amount: number, desc: string, period: string | null, due: Date): MockCharge => ({
        id: uid('chg'), iid, studentId: st.id, feeHeadId: head.id, feeHeadName: head.name, periodLabel: period, description: desc,
        amount, discountAmount: 0, paidAmount: 0, dueDate: toISODate(due), source: 'STRUCTURE', status: 'OPEN', createdAt: join.toISOString(), createdBy: 'System',
      });
      db.charges.push(mkCharge(hAdm!, 2000, 'Admission Fee (one-time)', null, addDays(join, 7)));
      db.charges.push(mkCharge(hExam!, 1200, `Exam Fee ${year.name}`, year.name, addDays(join, 7)));
      const tuitionAmt = struct.items.find((x) => x.feeHeadId === hTui!.id)!.amount;
      for (let m = new Date(join.getFullYear(), join.getMonth(), 1); m <= today; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
        const c = mkCharge(hTui!, tuitionAmt, `Tuition Fee - ${monthLabel(m)}`, periodKey(m), new Date(m.getFullYear(), m.getMonth(), 10));
        if (k % 7 === 3) { c.discountAmount = Math.round(tuitionAmt * 0.1); c.description += ' (10% sibling concession)'; }
        db.charges.push(c);
      }
    }
  }

  // Hostels for Sunrise
  const iid = inst.id;
  const boys: T<Hostel> = { id: uid('hos'), iid, name: 'Sunrise Boys Hostel', type: 'BOYS', address: 'Behind main campus', wardenName: 'Prakash Rout', wardenPhone: '9437012345', floors: 2, defaultRent: 4500, depositAmount: 5000, status: 'ACTIVE' };
  const girls: T<Hostel> = { id: uid('hos'), iid, name: 'Sunrise Girls Hostel', type: 'GIRLS', address: 'Lane 3, Saheed Nagar', wardenName: 'Sasmita Das', wardenPhone: '9437098765', floors: 1, defaultRent: 5000, depositAmount: 5000, status: 'ACTIVE' };
  db.hostels.push(boys, girls);
  const mkRooms = (h: Hostel, floors: number, perFloor: number, beds: number) => {
    for (let f = 1; f <= floors; f++) for (let r = 1; r <= perFloor; r++) {
      const room: MockRoom = { id: uid('room'), iid, hostelId: h.id, floorNo: f, roomNo: `${f}0${r}`, roomType: beds === 2 ? 'DOUBLE' : beds === 3 ? 'TRIPLE' : 'DORMITORY', capacity: beds, amenities: r % 2 ? ['Attached bathroom'] : ['AC', 'Attached bathroom'], monthlyRent: h.defaultRent + (r % 2 ? 0 : 1000), status: 'ACTIVE' };
      db.rooms.push(room);
      for (let b = 0; b < beds; b++) db.beds.push({ id: uid('bed'), iid, roomId: room.id, label: 'ABCD'[b]!, status: f === 2 && r === 6 && b === 2 ? 'BLOCKED' : 'AVAILABLE', rentOverride: null });
    }
  };
  mkRooms(boys, 2, 6, 3);
  mkRooms(girls, 1, 4, 2);
  // Lotus: hostel-only institution
  const lotus: T<Hostel> = { id: uid('hos'), iid: inst4.id, name: 'Lotus Main Block', type: 'GIRLS', address: 'Peenya 2nd Stage, Bengaluru', wardenName: 'Lotus Owner', wardenPhone: '9876500000', floors: 2, defaultRent: 7000, depositAmount: 10000, status: 'ACTIVE' };
  const lotus2: T<Hostel> = { id: uid('hos'), iid: inst4.id, name: 'Lotus Annexe', type: 'GIRLS', address: 'Peenya 2nd Stage, Bengaluru', wardenName: 'Lotus Owner', wardenPhone: '9876500000', floors: 1, defaultRent: 6000, depositAmount: 8000, status: 'ACTIVE' };
  db.hostels.push(lotus, lotus2);
  for (const [h, floors, per, bedsN] of [[lotus, 2, 3, 2], [lotus2, 1, 3, 3]] as const) for (let f = 1; f <= floors; f++) for (let r = 1; r <= per; r++) {
    const room: MockRoom = { id: uid('room'), iid: inst4.id, hostelId: h.id, floorNo: f, roomNo: `${f}0${r}`, roomType: bedsN === 2 ? 'DOUBLE' : 'TRIPLE', capacity: bedsN, amenities: ['Attached bathroom'], monthlyRent: h.defaultRent, status: 'ACTIVE' };
    db.rooms.push(room);
    for (let b = 0; b < bedsN; b++) db.beds.push({ id: uid('bed'), iid: inst4.id, roomId: room.id, label: 'ABC'[b]!, status: 'AVAILABLE', rentOverride: null });
  }
  db.students.filter((s) => s.iid === inst4.id).forEach((st, k) => {
    const bed = db.beds.filter((b) => b.iid === inst4.id && !db.allocations.some((a) => a.bedId === b.id))[k % 2 === 0 ? 0 : 1];
    if (!bed) return;
    const room = db.rooms.find((r) => r.id === bed.roomId)!; const h = db.hostels.find((x) => x.id === room.hostelId)!;
    db.allocations.push({ id: uid('alc'), iid: inst4.id, studentId: st.id, studentName: `${st.firstName} ${st.lastName}`, admissionNo: st.admissionNo, hostelId: h.id, hostelName: h.name, roomId: room.id, roomNo: room.roomNo, bedId: bed.id, bedLabel: bed.label, startDate: toISODate(addDays(today, -60 - k * 7)), plannedEndDate: toISODate(addDays(today, [8, 120, 200, -3, 45, 90, 13, 300, 60, 150][k]!)), actualEndDate: null, monthlyRent: room.monthlyRent, deposit: h.depositAmount, status: 'ACTIVE', previousAllocationId: null });
  });

  const hostelRent = db.feeHeads.find((h) => h.iid === iid && h.name === 'Hostel Rent')!;
  const hostelDep = db.feeHeads.find((h) => h.iid === iid && h.name === 'Hostel Security Deposit')!;
  const sunriseStudents = db.students.filter((s) => s.iid === iid && s.status === 'ACTIVE');
  const freeBeds = (hostelId: string, female: boolean) => db.beds.filter((b) => {
    const room = db.rooms.find((r) => r.id === b.roomId)!;
    return room.hostelId === hostelId && b.status === 'AVAILABLE' && !db.allocations.some((a) => a.bedId === b.id && a.status === 'ACTIVE') && !!female === (hostelId === girls.id);
  });
  const endOffsets = [200, 120, 9, 60, 3, 150, -4, 90, 12, 240, 45, 180, 30, 7, 100, 75, 210, 14, 130, 160, 25, 300];
  let idx = 0;
  for (const st of sunriseStudents.slice(0, 26)) {
    const female = st.gender === 'FEMALE';
    const bed = freeBeds(female ? girls.id : boys.id, female)[0];
    if (!bed) continue;
    const room = db.rooms.find((r) => r.id === bed.roomId)!;
    const hostel = female ? girls : boys;
    const start = new Date(yrStart, 5, 1 + (idx % 20));
    const end = addDays(today, endOffsets[idx % endOffsets.length]!);
    idx++;
    const alloc: T<HostelAllocation> = {
      id: uid('alc'), iid, studentId: st.id, studentName: `${st.firstName} ${st.lastName}`, admissionNo: st.admissionNo, hostelId: hostel.id, hostelName: hostel.name,
      roomId: room.id, roomNo: room.roomNo, bedId: bed.id, bedLabel: bed.label, startDate: toISODate(start), plannedEndDate: toISODate(end), actualEndDate: null,
      monthlyRent: room.monthlyRent, deposit: hostel.depositAmount, status: 'ACTIVE', previousAllocationId: null,
    };
    db.allocations.push(alloc);
    const base = { iid, studentId: st.id, studentName: alloc.studentName, discountAmount: 0, paidAmount: 0, source: 'HOSTEL' as const, status: 'OPEN' as const, createdAt: start.toISOString(), createdBy: 'System', allocationId: alloc.id };
    db.charges.push({ ...base, id: uid('chg'), feeHeadId: hostelDep.id, feeHeadName: hostelDep.name, periodLabel: null, description: `Hostel security deposit - Room ${room.roomNo} Bed ${bed.label}`, amount: hostel.depositAmount, dueDate: toISODate(start) });
    for (let m = new Date(start.getFullYear(), start.getMonth(), 1); m <= today; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
      db.charges.push({ ...base, id: uid('chg'), feeHeadId: hostelRent.id, feeHeadName: hostelRent.name, periodLabel: periodKey(m), description: `Hostel rent - ${monthLabel(m)} - Room ${room.roomNo} Bed ${bed.label}`, amount: room.monthlyRent, dueDate: toISODate(new Date(m.getFullYear(), m.getMonth(), 5)) });
    }
  }

  // Payments: most students paid most of their fees, some are defaulters.
  const modes = ['CASH', 'UPI', 'UPI', 'BANK_TRANSFER', 'CHEQUE'] as const;
  db.students.forEach((st, k) => {
    if (!db.institutions.find((i) => i.id === st.iid)!.subscription.modules.includes('FEES')) return;
    const charges = db.charges.filter((c) => c.studentId === st.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const total = charges.reduce((s, c) => s + c.amount - c.discountAmount, 0);
    const ratio = k % 6 === 0 ? 0.45 : k % 4 === 0 ? 0.7 : 0.92;
    let toPay = Math.round((total * ratio) / 500) * 500;
    let n = 0;
    while (toPay > 0 && n < 6) {
      const amt = Math.min(toPay, n === 0 ? 5000 + (k % 3) * 1500 : 4000 + (k % 4) * 1000);
      const daysAgo = Math.max(0, 150 - n * 28 - (k % 20));
      const paid = addDays(today, -daysAgo);
      recordPayment(db, st.iid, st.id, amt, modes[(k + n) % modes.length]!, toISODate(paid), k % 2 ? 'Rakesh Sahu' : 'Baoun (Owner)', undefined, paid.toISOString(), (k + n) % modes.length === 0 ? undefined : `UTR${600000000 + k * 977 + n}`, undefined, `${st.guardians[0]?.name ?? st.firstName} (${st.guardians[0]?.relation ?? 'Self'})`);
      toPay -= amt; n++;
    }
  });
  seedStaff(db, today);
  seedWardens(db);
  seedPerformance(db, today);
  db.audit.push({ id: uid('aud'), iid, at: new Date().toISOString(), userName: 'System', action: 'SEED', entity: 'Institution', entityId: iid, summary: 'Demo data created' });
  return db;
}

export function nextSeq(db: DB, key: string) { db.seq[key] = (db.seq[key] ?? 0) + 1; return db.seq[key]!; }

/** FIFO allocation of a payment to the oldest open charges. */
export function recordPayment(
  db: DB, iid: string, studentId: string, amount: number, mode: Payment['mode'], paidOn: string, collectedBy: string,
  manual?: { chargeId: string; amount: number }[], createdAt?: string, referenceNo?: string, remarks?: string, payerName?: string,
): T<Payment> {
  const inst = db.institutions.find((i) => i.id === iid)!;
  const st = db.students.find((s) => s.id === studentId)!;
  const cls = db.classes.find((c) => c.id === st.classId);
  const yr = db.years.find((y) => y.iid === iid && y.isCurrent);
  const n = nextSeq(db, `rcpt_${iid}`);
  const receiptNo = `${inst.settings.receiptPrefix}/${yr?.name ?? ''}/${String(n).padStart(4, '0')}`;
  const allocations: Payment['allocations'] = [];
  let left = amount;
  const open = db.charges.filter((c) => c.studentId === studentId && c.status !== 'CANCELLED' && c.status !== 'PAID').sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const plan = manual?.length ? manual : open.map((c) => ({ chargeId: c.id, amount: Infinity }));
  for (const p of plan) {
    if (left <= 0) break;
    const c = open.find((x) => x.id === p.chargeId);
    if (!c) continue;
    const due = c.amount - c.discountAmount - c.paidAmount;
    const take = Math.min(due, left, p.amount);
    if (take <= 0) continue;
    c.paidAmount += take; left -= take;
    c.status = c.paidAmount >= c.amount - c.discountAmount ? 'PAID' : 'PARTIAL';
    allocations.push({ chargeId: c.id, description: c.description, amount: take });
  }
  const pay: T<Payment> = {
    id: uid('pay'), iid, receiptNo, studentId, studentName: `${st.firstName} ${st.lastName}`, admissionNo: st.admissionNo, className: cls?.name,
    amount, mode, referenceNo, payerName, paidOn, collectedBy, remarks, status: 'ACTIVE', allocations, advanceAmount: left > 0 ? left : 0,
  };
  void createdAt;
  db.payments.push(pay);
  return pay;
}

/** Demo company team members besides the super admin. */
function companyTeam(): MockUser[] {
  return [
    { id: 'u_support', iid: null, name: 'Sneha (Support)', email: 'support@tuitionhub.test', roles: ['COMPANY_SUPPORT'], permissions: [], status: 'ACTIVE', password: 'Admin@123', failed: 0, phone: '9876543211' },
    { id: 'u_accounts', iid: null, name: 'Ravi (Accounts)', email: 'accounts@tuitionhub.test', roles: ['COMPANY_ACCOUNTS'], permissions: [], status: 'ACTIVE', password: 'Admin@123', failed: 0, phone: '9876543212' },
  ];
}

export function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === 10) return parsed;
      if (parsed.version === 9) { // keep the user's demo data, just add the company team
        parsed.users.push(...companyTeam().filter((u) => !parsed.users.some((x) => x.id === u.id)));
        parsed.version = 10; save(parsed); return parsed;
      }
    }
  } catch { /* corrupted demo data -> reseed */ }
  const fresh = seed();
  save(fresh);
  return fresh;
}

export function save(db: DB) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full: keep in memory */ }
}

export function resetDemo() { localStorage.removeItem(KEY); }
export const DB_KEY = KEY;
export type { T as Tenanted };


// ------------------------------------------------------------------ staff, attendance, payroll, expenses
const STAFF_SEED: [string, string, 'MALE' | 'FEMALE', 'TEACHING' | 'NON_TEACHING', string, number, string | null][] = [
  ['Baoun', 'Director', 'MALE', 'TEACHING', 'M.Tech', 40000, 'admin@sunrise.test'],
  ['Anita Mishra', 'Mathematics Teacher', 'FEMALE', 'TEACHING', 'M.Sc, B.Ed', 22000, 'teacher@sunrise.test'],
  ['Debasis Nayak', 'Physics Teacher', 'MALE', 'TEACHING', 'M.Sc', 21000, null],
  ['Ritu Patnaik', 'Chemistry Teacher', 'FEMALE', 'TEACHING', 'M.Sc', 20000, null],
  ['Rakesh Sahu', 'Accountant', 'MALE', 'NON_TEACHING', 'B.Com', 18000, 'accounts@sunrise.test'],
  ['Prakash Rout', 'Warden (Boys)', 'MALE', 'NON_TEACHING', 'BA', 15000, 'warden@sunrise.test'],
  ['Sasmita Das', 'Warden (Girls)', 'FEMALE', 'NON_TEACHING', 'BA', 15000, null],
  ['Manoj Behera', 'Office Assistant', 'MALE', 'NON_TEACHING', '12th', 11000, 'staff@sunrise.test'],
];

export function isWorkingDay(date: string, weeklyOff: number[]) {
  const [y, m, d] = date.split('-').map(Number);
  return !weeklyOff.includes(new Date(y!, m! - 1, d!).getDay());
}
export function monthDates(month: string) {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(y!, m!, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** Payroll rule: payable days = working days - absent - 0.5 x half days (paid leave counts as present).
 *  Unmarked past working days count as present only if the institution enables that setting. */
export function computePayslip(db: DB, iid: string, staff: Staff, month: string): Omit<Payslip, 'id' | 'status'> {
  const inst = db.institutions.find((i) => i.id === iid)!;
  const today = toISODate();
  const hol = new Set(db.holidays.filter((h) => h.iid === iid && h.type === 'HOLIDAY').map((h) => h.date));
  const work = (d: string) => isWorkingDay(d, inst.settings.weeklyOff) && !hol.has(d); // holidays are paid, not working days
  const dates = monthDates(month).filter((d) => work(d) && d <= today);
  const allDates = monthDates(month).filter(work);
  const recs = db.staffAttendance.filter((a) => a.iid === iid && a.staffId === staff.id && a.date.startsWith(month));
  const get = (d: string) => recs.find((r) => r.date === d)?.status;
  let present = 0, leave = 0, absent = 0, half = 0, holiday = 0, late = 0;
  for (const d of dates) {
    const st = get(d);
    if (st === 'PRESENT') present++; else if (st === 'LATE') { present++; late++; } else if (st === 'LEAVE') leave++; else if (st === 'HALF_DAY') half++; else if (st === 'HOLIDAY') holiday++;
    else if (st === 'ABSENT') absent++; else if (inst.settings.unmarkedDaysAsPresent) present++; else absent++;
  }
  const workingDays = allDates.length;
  const future = allDates.length - dates.length; // days not yet happened count as payable (mid-month preview)
  // Late rule: every N late marks = half a day's pay deducted (configurable per institution).
  const lr = inst.settings.lateRule;
  const lateDeductionDays = lr?.enabled && lr.latesPerHalfDay > 0 ? Math.floor(late / lr.latesPerHalfDay) * 0.5 : 0;
  const payableDays = Math.max(0, workingDays - absent - half * 0.5 - lateDeductionDays);
  const allowanceTotal = staff.salary.allowances.reduce((s, a) => s + a.amount, 0);
  const gross = staff.salary.basic + allowanceTotal;
  const lop = workingDays ? Math.round(((gross / workingDays) * (workingDays - payableDays)) * 100) / 100 : 0;
  const ded = staff.salary.deductions.reduce((s, a) => s + a.amount, 0);
  void future;
  return {
    month, staffId: staff.id, staffName: staff.name, employeeCode: staff.employeeCode, designation: staff.designation,
    workingDays, payableDays, presentDays: present + holiday, leaveDays: leave, absentDays: absent, halfDays: half, lateDays: late, lateDeductionDays,
    basic: staff.salary.basic, allowances: staff.salary.allowances, deductions: staff.salary.deductions, gross, lopAmount: lop,
    bonus: 0, advanceDeduction: 0, totalDeductions: Math.round((lop + ded) * 100) / 100, net: Math.round((gross - lop - ded) * 100) / 100,
  };
}

function seedStaff(db: DB, today: Date) {
  const iid = 'inst_sunrise';
  const inst = db.institutions.find((i) => i.id === iid)!;
  seedHolidays(db, today);
  const cls = db.classes.filter((c) => c.iid === iid);
  STAFF_SEED.forEach(([name, designation, gender, staffType, qualification, basic, email], k) => {
    const n = nextSeq(db, `emp_${iid}`);
    const hra = Math.round(basic * 0.2); const ta = 1500;
    const st: T<Staff> = {
      id: uid('stf'), iid, employeeCode: `EMP${String(n).padStart(3, '0')}`, name, gender, phone: `98${String(77000000 + k * 1373).slice(0, 8)}`,
      email: email ?? `${name.split(' ')[0]!.toLowerCase()}@sunrise.test`, staffType, designation, qualification, joiningDate: toISODate(addDays(today, -400 + k * 30)),
      address: 'Bhubaneswar, Odisha', emergencyContact: '9437000000', status: 'ACTIVE', loginStatus: email ? 'ACTIVE' : 'NONE',
      assignments: staffType === 'TEACHING' && k > 0 ? cls.slice(k - 1, k + 1).map((c) => ({ id: uid('ta'), classId: c.id, sectionId: null, subjectId: null })) : [],
      shift: staffType === 'TEACHING' && k > 0 ? { start: '08:30', end: '18:30', graceMinutes: 10 } : { start: '09:00', end: '17:00', graceMinutes: 10 },
      salary: { basic, allowances: [{ name: 'HRA', amount: hra }, { name: 'Travel allowance', amount: ta }], deductions: basic >= 15000 ? [{ name: 'PF', amount: Math.round(basic * 0.12) }, { name: 'Professional tax', amount: 200 }] : [{ name: 'Professional tax', amount: 150 }] },
      leaveBalance: { CASUAL: 8, SICK: 6, EARNED: 10, UNPAID: 0 },
    };
    db.staff.push(st);
  });
  // Attendance from the 1st of last month until today
  const start = new Date(today.getFullYear(), today.getMonth() - 2, 1);
  const todayISO = toISODate(today);
  let seedN = 7;
  const rnd = () => { seedN = (seedN * 9301 + 49297) % 233280; return seedN / 233280; };
  for (let d = new Date(start); toISODate(d) <= todayISO; d = addDays(d, 1)) {
    const date = toISODate(d);
    if (!isWorkingDay(date, inst.settings.weeklyOff) || db.holidays.some((h) => h.iid === iid && h.date === date && h.type === 'HOLIDAY')) continue;
    for (const s of db.staff.filter((x) => x.iid === iid)) {
      const sh = s.shift ?? inst.settings.defaultShift;
      const [sh0, sm0] = sh.start.split(':').map(Number); const [eh0, em0] = sh.end.split(':').map(Number);
      const at = (base: number, add: number) => { const m = base + add; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
      const startM = sh0! * 60 + sm0!; const endM = eh0! * 60 + em0!;
      if (date === todayISO) {
        const r = rnd();
        if (r < 0.55) db.staffAttendance.push({ iid, staffId: s.id, date, status: 'PRESENT', checkIn: at(startM, -5 + Math.floor(rnd() * 12)), checkOut: null, source: 'SELF' });
        else if (r < 0.7) db.staffAttendance.push({ iid, staffId: s.id, date, status: 'LATE', checkIn: at(startM, 18 + Math.floor(rnd() * 25)), checkOut: null, source: 'SELF' });
        continue;
      }
      const r = rnd();
      const status: StaffAttendanceStatus = r < 0.8 ? 'PRESENT' : r < 0.88 ? 'LATE' : r < 0.92 ? 'HALF_DAY' : r < 0.96 ? 'ABSENT' : 'LEAVE';
      const checkIn = status === 'PRESENT' ? at(startM, -8 + Math.floor(rnd() * 16)) : status === 'LATE' ? at(startM, 15 + Math.floor(rnd() * 40)) : status === 'HALF_DAY' ? at(startM, 0) : null;
      const checkOut = status === 'PRESENT' || status === 'LATE' ? at(endM, Math.floor(rnd() * 25)) : status === 'HALF_DAY' ? at(startM, Math.round((endM - startM) / 2)) : null;
      db.staffAttendance.push({ iid, staffId: s.id, date, status, checkIn, checkOut, source: 'ADMIN', markedBy: 'Rakesh Sahu' });
    }
  }
  const staffList = db.staff.filter((x) => x.iid === iid);
  const anita = staffList[1]!; const deb = staffList[2]!; const ritu = staffList[3]!;
  db.leaves.push(
    { id: uid('lv'), iid, staffId: anita.id, staffName: anita.name, type: 'CASUAL', fromDate: toISODate(addDays(today, 3)), toDate: toISODate(addDays(today, 4)), days: 2, reason: 'Family function in Puri', status: 'PENDING', appliedAt: new Date().toISOString() },
    { id: uid('lv'), iid, staffId: deb.id, staffName: deb.name, type: 'SICK', fromDate: toISODate(addDays(today, -12)), toDate: toISODate(addDays(today, -11)), days: 2, reason: 'Fever', status: 'APPROVED', appliedAt: addDays(today, -13).toISOString(), decidedBy: 'Baoun (Owner)', decidedAt: addDays(today, -13).toISOString() },
    { id: uid('lv'), iid, staffId: ritu.id, staffName: ritu.name, type: 'EARNED', fromDate: toISODate(addDays(today, -5)), toDate: toISODate(addDays(today, -1)), days: 4, reason: 'Personal travel', status: 'REJECTED', appliedAt: addDays(today, -8).toISOString(), decidedBy: 'Baoun (Owner)', decidedAt: addDays(today, -7).toISOString(), decisionNote: 'Exam week, please reschedule' },
  );
  // Payroll of two months ago: generated, finalised and paid on the 5th of last month.
  // Last month's payroll is left for the user to generate (the normal monthly workflow).
  const lm = new Date(today.getFullYear(), today.getMonth() - 2, 1);
  const lastMonth = `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, '0')}`;
  const paidOn = toISODate(new Date(today.getFullYear(), today.getMonth() - 1, 5));
  for (const s of staffList) {
    const p = computePayslip(db, iid, s, lastMonth);
    db.payslips.push({ ...p, id: uid('psl'), iid, status: 'PAID', paidOn, paymentMode: 'BANK_TRANSFER', paymentReference: `NEFT${Math.floor(rnd() * 1e8)}`, paidBy: 'Rakesh Sahu' });
    db.expenses.push({ id: uid('exp'), iid, date: paidOn, category: 'Salary', description: `Salary ${lastMonth} - ${s.name}`, amount: p.net, paidTo: s.name, mode: 'BANK_TRANSFER', createdBy: 'Rakesh Sahu', source: 'PAYROLL' });
  }
  // Expenses for the last 3 months
  for (let m = 0; m < 3; m++) {
    const base = new Date(today.getFullYear(), today.getMonth() - m, 1);
    const day = (n: number) => toISODate(new Date(base.getFullYear(), base.getMonth(), Math.min(n, m === 0 ? today.getDate() : 28)));
    const items: [string, string, number, string, number][] = [
      ['Rent', 'Building rent', 25000, 'Mr. Mohapatra (Landlord)', 3], ['Electricity', 'TPCODL electricity bill', 3800 + m * 420, 'TPCODL', 8],
      ['Internet & Phone', 'Broadband + phone', 1199, 'Airtel', 10], ['Stationery', 'Markers, registers, printing', 1450 + m * 200, 'Local store', 14],
      ['Hostel Mess', 'Groceries & vegetables for hostel mess', 18500 + m * 900, 'Bhubaneswar Wholesale', 6], ['Maintenance', 'Plumbing & repairs', 2200, 'Repair service', 20],
    ];
    for (const [category, description, amount, paidTo, d] of items) {
      if (m === 0 && d > today.getDate()) continue;
      db.expenses.push({ id: uid('exp'), iid, date: day(d), category, description, amount, paidTo, mode: category === 'Rent' ? 'BANK_TRANSFER' : 'UPI', reference: undefined, createdBy: 'Rakesh Sahu', source: 'MANUAL' });
    }
  }
  seedSchedule(db, today);
  db.attendanceRequests.push({ id: uid('arq'), iid, staffId: staffList[7]!.id, staffName: staffList[7]!.name, date: toISODate(addDays(today, -3)), requestedStatus: 'PRESENT', checkIn: '09:05', checkOut: '17:10', reason: 'Forgot to check in, was at the front desk all day', status: 'PENDING', appliedAt: addDays(today, -2).toISOString() });
  if (today.getDate() > 3) db.expenses.push({ id: uid('exp'), iid, date: toISODate(new Date(today.getFullYear(), today.getMonth(), 2)), category: 'Marketing', description: 'Pamphlets for new batch', amount: 3500, paidTo: 'Print shop', mode: 'CASH', createdBy: 'Baoun (Owner)', source: 'MANUAL' });
  // Student attendance: last ~2 months of working days, and today for the first classes only (so "not marked yet" shows too)
  const students = db.students.filter((s) => s.iid === iid && s.status === 'ACTIVE');
  const markers = ['Anita Mishra', 'Debasis Nayak', 'Ritu Patnaik', 'Baoun'];
  let marked = 0;
  for (let d = addDays(today, -1); marked < 40; d = addDays(d, -1)) {
    const date = toISODate(d);
    if (!isWorkingDay(date, inst.settings.weeklyOff)) continue;
    marked++;
    for (const s of students) { const r = rnd(); db.studentAttendance.push({ iid, classId: s.classId, studentId: s.id, date, status: r < 0.87 ? 'PRESENT' : r < 0.93 ? 'ABSENT' : r < 0.97 ? 'LATE' : 'LEAVE', markedBy: markers[s.classId.length % 4], markedAt: `${date}T03:45:00.000Z` }); }
  }
  if (isWorkingDay(toISODate(today), inst.settings.weeklyOff)) {
    const firstClasses = db.classes.filter((c) => c.iid === iid).sort((a, b) => a.displayOrder - b.displayOrder).slice(0, 2).map((c) => c.id);
    for (const s of students.filter((x) => firstClasses.includes(x.classId))) { const r = rnd(); db.studentAttendance.push({ iid, classId: s.classId, studentId: s.id, date: toISODate(today), status: r < 0.85 ? 'PRESENT' : r < 0.93 ? 'ABSENT' : 'LATE', markedBy: 'Anita Mishra', markedAt: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 10).toISOString() }); }
  }
}


function seedHolidays(db: DB, today: Date) {
  const y = today.getFullYear();
  const list: [string, string, 'HOLIDAY' | 'EVENT'][] = [
    [`${y}-01-26`, 'Republic Day', 'HOLIDAY'], [`${y}-08-15`, 'Independence Day', 'HOLIDAY'], [`${y}-10-02`, 'Gandhi Jayanti', 'HOLIDAY'],
    [`${y}-12-25`, 'Christmas', 'HOLIDAY'], [`${y + 1}-01-01`, 'New Year', 'HOLIDAY'], [`${y + 1}-01-14`, 'Makar Sankranti', 'HOLIDAY'], [`${y + 1}-01-26`, 'Republic Day', 'HOLIDAY'],
    [toISODate(addDays(today, 10)), 'Parent-teacher meeting', 'EVENT'], [toISODate(addDays(today, -20)), 'Local festival holiday', 'HOLIDAY'],
  ];
  for (const iid of ['inst_sunrise', 'inst_lotus', 'inst_green']) for (const [date, name, type] of list) db.holidays.push({ id: uid('hol'), iid, date, name, type });
}

/** Weekly timetable for Sunrise: every class has a daily session (Mon-Sat) at a different time, no teacher double-booking. */
function seedSchedule(db: DB, today: Date) {
  const ttStart = toISODate(addDays(today, -45)); // timetable started 45 days ago
  const iid = 'inst_sunrise';
  const classes = db.classes.filter((c) => c.iid === iid).sort((a, b) => a.displayOrder - b.displayOrder);
  const teachers = db.staff.filter((s) => s.iid === iid && s.staffType === 'TEACHING');
  const TIMES: [string, string][] = [['07:00', '08:00'], ['16:00', '17:00'], ['17:15', '18:15'], ['18:30', '19:30']];
  const ROOMS = ['Room 1', 'Room 2', 'Lab', 'Hall'];
  classes.forEach((cls, c) => {
    const subs = db.subjects.filter((s) => s.classId === cls.id);
    for (let d = 1; d <= 6; d++) {
      const ti = (c + d) % 4; const teacher = teachers[(c + d + Math.floor(c / 4)) % teachers.length]!;
      db.timetable.push({ id: uid('tt'), iid, classId: cls.id, sectionId: null, subjectId: subs[(d - 1) % subs.length]?.id ?? null, staffId: teacher.id, dayOfWeek: d, startTime: TIMES[ti]![0], endTime: TIMES[ti]![1], room: ROOMS[ti], effectiveFrom: ttStart, effectiveTo: null });
      if (d === 6 && c < 2) db.timetable.push({ id: uid('tt'), iid, classId: cls.id, sectionId: null, subjectId: subs[2]?.id ?? null, staffId: teachers[(c + 2) % teachers.length]!.id, dayOfWeek: 6, startTime: '10:00', endTime: '11:30', room: 'Hall', effectiveFrom: ttStart, effectiveTo: null }); // weekend test
    }
  });
  // Date-specific changes: cancel tomorrow's first class, an extra doubt-clearing class in 3 days.
  const tomorrow = addDays(today, 1);
  const tSlot = db.timetable.find((t) => t.iid === iid && t.dayOfWeek === tomorrow.getDay());
  if (tSlot) db.overrides.push({ id: uid('ovr'), iid, type: 'CANCEL', date: toISODate(tomorrow), slotId: tSlot.id, classId: tSlot.classId, sectionId: null, subjectId: tSlot.subjectId, staffId: tSlot.staffId, startTime: tSlot.startTime, endTime: tSlot.endTime, note: 'Teacher on exam duty', createdBy: 'Baoun (Owner)', createdAt: new Date().toISOString() });
  const xd = addDays(today, 3);
  db.overrides.push({ id: uid('ovr'), iid, type: 'EXTRA', date: toISODate(xd), slotId: null, classId: classes[2]!.id, sectionId: null, subjectId: db.subjects.find((s) => s.classId === classes[2]!.id)?.id ?? null, staffId: teachers[1]!.id, startTime: '19:45', endTime: '20:45', room: 'Room 1', note: 'Extra doubt-clearing class before test', createdBy: 'Baoun (Owner)', createdAt: new Date().toISOString() });
  // Past sessions since the timetable started: most were conducted with class-wise attendance, a few were missed.
  const inst = db.institutions.find((i) => i.id === iid)!;
  let n = 11;
  const rnd = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; };
  for (let k = 1; k <= 45; k++) {
    const d = addDays(today, -k); const date = toISODate(d);
    if (!isWorkingDay(date, inst.settings.weeklyOff) || db.holidays.some((h) => h.iid === iid && h.date === date && h.type === 'HOLIDAY')) continue;
    for (const t of db.timetable.filter((x) => x.iid === iid && x.dayOfWeek === d.getDay())) {
      const key = `${date}_${t.id}`;
      if (k > 3 && rnd() < 0.06) continue; // attendance not taken for this period
      const students = db.students.filter((s) => s.iid === iid && s.classId === t.classId && s.status === 'ACTIVE');
      let present = 0;
      for (const st of students) { const r = rnd(); const status: StudentAttendanceStatus = r < 0.86 ? 'PRESENT' : r < 0.93 ? 'ABSENT' : 'LATE'; if (status !== 'ABSENT') present++; db.sessionAttendance.push({ iid, key, date, studentId: st.id, status }); }
      const late = rnd() < 0.12 ? 5 + Math.floor(rnd() * 15) : 0;
      const [h, m] = t.startTime.split(':').map(Number); const sm = h! * 60 + m! + late;
      const teacher = db.staff.find((s) => s.id === t.staffId);
      db.sessionLogs.push({ iid, key, date, startedAt: `${String(Math.floor(sm / 60)).padStart(2, '0')}:${String(sm % 60).padStart(2, '0')}`, by: teacher?.name ?? 'Admin', lateMinutes: late, present, total: students.length, savedAt: d.toISOString() });
    }
  }
}

/** Wardens on duty for every hostel; linked to staff records where they exist. */
function seedWardens(db: DB) {
  const staffBy = (name: string) => db.staff.find((s) => s.name === name);
  for (const h of db.hostels) {
    const list: HostelWarden[] = [];
    const main = staffBy(h.wardenName ?? '');
    list.push({ id: uid('wdn'), staffId: main?.id ?? null, name: h.wardenName ?? 'Warden', phone: main?.phone ?? h.wardenPhone ?? '', role: 'WARDEN', duty: 'Day (8 AM - 8 PM)', gender: main?.gender ?? (h.type === 'GIRLS' ? 'FEMALE' : 'MALE'), isPrimary: true });
    if (h.iid === 'inst_sunrise') list.push(h.type === 'GIRLS'
      ? { id: uid('wdn'), staffId: null, name: 'Mamata Jena', phone: '9437055501', role: 'NIGHT', duty: 'Night (8 PM - 8 AM)', gender: 'FEMALE' }
      : { id: uid('wdn'), staffId: null, name: 'Sanjay Pradhan', phone: '9437055502', role: 'NIGHT', duty: 'Night (8 PM - 8 AM)', gender: 'MALE' });
    if (h.iid === 'inst_lotus') list.push({ id: uid('wdn'), staffId: null, name: h.name.includes('Annexe') ? 'Kavya Reddy' : 'Lakshmi Gowda', phone: h.name.includes('Annexe') ? '9845011223' : '9845011224', role: 'ASSISTANT', duty: 'Evening (2 PM - 10 PM)', gender: 'FEMALE' });
    h.wardens = list;
    h.wardenName = list[0]!.name; h.wardenPhone = list[0]!.phone;
  }
}

/** Test marks over the last ~5 months with a realistic improvement curve per student, plus monthly teacher ratings. */
function seedPerformance(db: DB, today: Date) {
  const iid = 'inst_sunrise';
  let sN = 11;
  const rnd = () => { sN = (sN * 9301 + 49297) % 233280; return sN / 233280; };
  const teachers = db.staff.filter((s) => s.iid === iid && s.staffType === 'TEACHING');
  const subjectTeacher: Record<string, string> = { Mathematics: 'Anita Mishra', Physics: 'Debasis Nayak', Chemistry: 'Ritu Patnaik', English: 'Baoun' };
  const plan: [number, Assessment['type'], number, string][] = [[150, 'UNIT_TEST', 25, 'Unit Test 1'], [122, 'MONTHLY_TEST', 50, 'Monthly Test (Aug)'], [94, 'UNIT_TEST', 25, 'Unit Test 2'], [66, 'MID_TERM', 100, 'Mid-Term Exam'], [38, 'MONTHLY_TEST', 50, 'Monthly Test (Oct)'], [12, 'UNIT_TEST', 25, 'Unit Test 3']];
  const ability: Record<string, { base: number; slope: number; sub: Record<string, number> }> = {};
  for (const cls of db.classes.filter((c) => c.iid === iid)) {
    const studs = db.students.filter((s) => s.classId === cls.id && s.status === 'ACTIVE');
    for (const st of studs) ability[st.id] = { base: 42 + rnd() * 42, slope: -1.5 + rnd() * 5, sub: {} };
    for (const sub of db.subjects.filter((x) => x.classId === cls.id)) {
      for (const st of studs) ability[st.id]!.sub[sub.id] = -9 + rnd() * 18;
      plan.forEach(([ago, type, max, name], k) => {
        const date = toISODate(addDays(today, -ago - (sub.name.length % 3)));
        const by = subjectTeacher[sub.name] ?? teachers[0]?.name ?? 'Admin';
        const a = { id: uid('asm'), iid, name, type, classId: cls.id, sectionId: null, subjectId: sub.id, date, maxMarks: max, passMarks: Math.round(max * 0.35), description: `${sub.name} - chapters ${k * 2 + 1}-${k * 2 + 2}`, createdBy: by, createdAt: `${date}T10:00:00.000Z` };
        db.assessments.push(a);
        for (const st of studs) {
          const ab = ability[st.id]!;
          const absent = rnd() < 0.04;
          const pct = Math.max(8, Math.min(99, ab.base + ab.sub[sub.id]! + ab.slope * k + (rnd() - 0.5) * 12));
          const marks = absent ? null : Math.round((pct / 100) * max * 2) / 2;
          db.results.push({ iid, assessmentId: a.id, studentId: st.id, marks, absent, remark: absent ? 'Absent' : pct >= 85 ? 'Excellent' : pct < 40 ? 'Needs extra practice' : undefined, updatedBy: by, updatedAt: `${date}T18:00:00.000Z` });
        }
      });
    }
    // An upcoming test with no marks yet
    const first = db.subjects.find((x) => x.classId === cls.id);
    if (first) db.assessments.push({ id: uid('asm'), iid, name: 'Unit Test 4', type: 'UNIT_TEST', classId: cls.id, sectionId: null, subjectId: first.id, date: toISODate(addDays(today, 6)), maxMarks: 25, passMarks: 9, description: 'Upcoming', createdBy: subjectTeacher[first.name] ?? 'Admin', createdAt: new Date().toISOString() });
    // Monthly ratings for the last 3 months
    for (const st of studs) {
      const ab = ability[st.id]!;
      for (let m = 3; m >= 1; m--) {
        const d = new Date(today.getFullYear(), today.getMonth() - m + 1, 1);
        const period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const lvl = (ab.base + ab.slope * (3 - m) * 2) / 20;
        const sc = (o: number) => Math.max(1, Math.min(5, Math.round(lvl + o + (rnd() - 0.5) * 1.4)));
        const scores = { UNDERSTANDING: sc(0), HOMEWORK: sc(0.4), PARTICIPATION: sc(0.2), DISCIPLINE: sc(0.6), BEHAVIOUR: sc(0.8) };
        const overall = Math.round((Object.values(scores).reduce((a, b) => a + b, 0) / 5) * 10) / 10;
        const by = teachers[1 + (m % 3)] ?? teachers[0]!;
        db.ratings.push({ id: uid('rat'), iid, studentId: st.id, period, scores, overall, comment: overall >= 4 ? 'Consistent and attentive. Keep it up.' : overall >= 3 ? 'Good effort. Revise regularly and ask doubts in class.' : 'Needs to complete homework on time and focus in class.', ratedBy: by.name, ratedById: by.id, createdAt: addDays(d, 27).toISOString() });
      }
    }
  }
}

/** Company website content. The app owner edits all of it from Website & Offers. */
export function defaultSite(): SiteContent {
  const id = (p: string, n: number) => `${p}_${n}`;
  const inDays = (n: number) => toISODate(addDays(new Date(), n));
  return {
    theme: { primary: '#4F46E5', accent: '#F59E0B', dark: '#0B1026', text: '#0F172A', gradientFrom: '#6366F1', gradientTo: '#EC4899' },
    announcement: { active: true, text: 'New: tests & marks with student progress reports, WhatsApp contact on every profile, and hostel warden contacts.' },
    hero: {
      badge: 'Made in Bengaluru for Indian institutions',
      title: 'Run your whole institute from',
      highlight: 'one simple app',
      subtitle: 'Students, fees, attendance, timetable, tests, staff salary and hostels, all in one place. Branded with your logo. Start free for 30 days, no card needed.',
      primaryCta: 'Join as institution', secondaryCta: 'See plans & pricing',
      stats: [{ value: '30 days', label: 'free trial' }, { value: '9+', label: 'modules' }, { value: '100%', label: 'cloud, works on mobile' }],
    },
    about: {
      title: 'About SR Software Technologies',
      body: 'We are a software company based in Peenya 2nd Stage, Bengaluru. We build practical, affordable software for tuition centres, coaching institutes, schools, colleges and hostels, and custom software for businesses.',
      points: ['Local support on phone and WhatsApp', 'Your data stays private to your institution', 'Pay only for the modules you use', 'Regular free updates with new features'],
    },
    servicesTitle: 'What we do', servicesSubtitle: 'Products and services from SR Software Technologies',
    services: [
      { id: id('svc', 1), icon: 'graduation', title: 'TuitionHub institution software', description: 'Complete management for tuition, coaching, schools, colleges and hostels. Ready to use in a day.', price: 'From ₹799 / month', active: true },
      { id: id('svc', 2), icon: 'code', title: 'Custom software development', description: 'Web and mobile apps built for your business process, using Java, Spring Boot and React.', price: 'Quote on request', active: true },
      { id: id('svc', 3), icon: 'globe', title: 'Website design', description: 'Fast, mobile-friendly websites for institutes and small businesses, with your branding.', price: 'From ₹9,999', active: true },
      { id: id('svc', 4), icon: 'headset', title: 'Setup, data import & training', description: 'We import your students and fees from Excel and train your staff on video call.', price: 'Free with yearly plans', active: true },
    ],
    featuresTitle: 'Everything your institute needs', featuresSubtitle: 'Turn on only the modules you need. Add more any time.',
    features: [
      { id: id('ftr', 1), icon: 'users', title: 'Students & admissions', description: 'Class-wise onboarding, profiles, guardians, documents and photo.', active: true },
      { id: id('ftr', 2), icon: 'wallet', title: 'Fees & receipts', description: 'Monthly, yearly and extra fees, part payments, dues, receipts and reminders.', active: true },
      { id: id('ftr', 3), icon: 'calendar', title: 'Attendance & timetable', description: 'Daily and class-wise attendance, calendar, holidays and track sheets.', active: true },
      { id: id('ftr', 4), icon: 'chart', title: 'Tests & progress reports', description: 'Marks, ranks, ratings, improvement trend and reports for parents.', badge: 'New', active: true },
      { id: id('ftr', 5), icon: 'clock', title: 'Staff, leave & payroll', description: 'Shifts, late marks, leave approvals and one-click salary slips.', active: true },
      { id: id('ftr', 6), icon: 'bed', title: 'Hostel management', description: 'Multiple hostels, colour-coded beds, allocations, rent and wardens.', active: true },
      { id: id('ftr', 7), icon: 'message', title: 'WhatsApp in one click', description: 'Message parents, staff and wardens with ready templates.', badge: 'New', active: true },
      { id: id('ftr', 8), icon: 'shield', title: 'Secure & private', description: 'Role-based access, audit log, encrypted connection and daily backups.', active: true },
      { id: id('ftr', 9), icon: 'smartphone', title: 'Works on any phone', description: 'No app to install. Open in the browser on mobile, tablet or laptop.', active: true },
    ],
    pricingTitle: 'Simple pricing', pricingSubtitle: 'Every plan starts with a 30-day free trial. Cancel any time.',
    offers: [
      { id: id('off', 1), title: 'Launch offer: 20% off yearly plans', description: 'Pay yearly and save 20% on top of the yearly discount.', code: 'LAUNCH20', discountPercent: 20, extraFreeDays: 0, validUntil: inDays(45), active: true, highlight: true, planIds: [] },
      { id: id('off', 2), title: 'Extra 15 days free', description: 'Use this code when you join to get 45 days free instead of 30.', code: 'EXTRA15', discountPercent: 0, extraFreeDays: 15, validUntil: inDays(30), active: true, highlight: false, planIds: [] },
    ],
    faqs: [
      { id: id('faq', 1), q: 'Is there really a free trial?', a: 'Yes. Every new institution gets 30 days free with all features of the chosen plan. No card or payment is needed to start.' },
      { id: id('faq', 2), q: 'What happens after the free trial?', a: 'You choose a plan and pay by UPI or bank transfer. Your data stays safe. If you do not pay, the app becomes read-only until you renew.' },
      { id: id('faq', 3), q: 'Can I use only the modules I need?', a: 'Yes. You can take only Students & Fees, only Staff & Payroll, only Hostel, or everything together.' },
      { id: id('faq', 4), q: 'Will my logo and colours be shown?', a: 'Yes. Your institution gets its own login page with your logo, banner and colours.' },
      { id: id('faq', 5), q: 'Is my data safe?', a: 'Each institution can see only its own data. Access is controlled by roles, every change is logged, and backups are taken daily.' },
    ],
    contact: { phone: '+91 90000 00000', whatsapp: '9000000000', email: 'support@example.com', address: 'Peenya 2nd Stage, Bengaluru, Karnataka 560058', hours: 'Mon - Sat, 9:30 AM - 7:00 PM' },
    sections: { services: true, features: true, pricing: true, offers: true, faq: true, contact: true },
    payment: { upiId: 'srsoftware@upi', payeeName: 'SR Software Technologies', bankName: 'Your bank name', accountName: 'SR Software Technologies', accountNumber: 'XXXXXXXXXXXX', ifsc: 'XXXX0000000', instructions: 'Pay by UPI or bank transfer, then enter the UTR / transaction ID below. We activate your plan within a few working hours after checking the payment.' },
  };
}
