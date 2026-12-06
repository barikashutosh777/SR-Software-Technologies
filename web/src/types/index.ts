import type { Module } from '@/lib/modules';
export type { Module };
export type ID = string;

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface Branding {
  logoUrl?: string | null;
  bannerUrl?: string | null;
  primaryColor: string; // #RRGGBB
  secondaryColor: string; // #RRGGBB
  tagline?: string | null;
  receiptFooter?: string | null;
}

export interface InstitutionSettings {
  /** Kept for compatibility; the Hostel module is now controlled by the subscription. */
  hostelEnabled: boolean;
  staffSelfAttendance: boolean;
  unmarkedDaysAsPresent: boolean;
  weeklyOff: number[]; // 0 = Sunday
  defaultShift: StaffShift;
  lateRule: { enabled: boolean; latesPerHalfDay: number };
  attendanceRetentionMonths: number;
  hostelEndingSoonDays: number;
  receiptPrefix: string;
  teachersCanRecordPayments: boolean;
  lateFeeEnabled: boolean;
}

export type InstitutionType = 'TUITION' | 'COACHING' | 'SCHOOL' | 'COLLEGE';
export type InstitutionStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED';

export interface Institution {
  id: ID;
  slug: string;
  name: string;
  type: InstitutionType;
  email: string;
  phone: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  status: InstitutionStatus;
  setupCompleted: boolean;
  setupStep: number;
  branding: Branding;
  settings: InstitutionSettings;
  createdAt: string;
  studentCount?: number;
  trialEndsAt?: string;
  subscription: Subscription;
  usage?: InstitutionUsage;
}

export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
export interface Subscription {
  planId?: ID | null;
  planName: string;
  modules: Module[];
  isTrial: boolean;
  validUntil: string; // YYYY-MM-DD
  status: SubscriptionStatus; // computed by the API
  maxStudents?: number | null;
  maxStaff?: number | null;
  notes?: string;
}
export interface InstitutionUsage { students: number; staff: number; hostels: number; beds: number; payments: number; users: number; lastActivityAt?: string }

export interface Plan {
  id: ID; name: string; description?: string; modules: Module[]; monthlyPrice: number; yearlyPrice: number;
  maxStudents?: number | null; maxStaff?: number | null; trialDays: number; isActive: boolean; isDefault: boolean; institutionCount?: number;
}
export type SubscriptionEventType = 'CREATED' | 'PLAN_CHANGED' | 'MODULES_CHANGED' | 'FREE_PERIOD' | 'PAYMENT_RECEIVED' | 'EXTENDED' | 'ACTIVATED' | 'SUSPENDED' | 'NOTE';
export interface SubscriptionEvent { id: ID; institutionId: ID; at: string; type: SubscriptionEventType; description: string; by: string; amount?: number; months?: number; validUntil?: string }
export interface PlatformSettings {
  companyName: string; address: string; supportEmail: string; supportPhone: string; website?: string; logoUrl?: string | null;
  defaultPlanId?: ID | null; defaultTrialDays: number; expiryGraceDays: number; gstPercent?: number;
  announcement: { active: boolean; text: string; level: 'info' | 'warning' };
}
export interface PlatformInfo { companyName: string; supportEmail: string; supportPhone: string; announcement?: PlatformSettings['announcement'] | null }
export interface PlatformDashboard {
  totals: { institutions: number; active: number; trial: number; expired: number; suspended: number; expiringSoon: number; students: number; staff: number };
  estimatedMrr: number;
  moduleAdoption: { module: Module; count: number }[];
  recentSignups: Institution[];
  expiring: Institution[];
  monthlySignups: { month: string; count: number }[];
}

export interface PublicBranding {
  slug: string;
  name: string;
  branding: Branding;
}

export type CompanyRole = 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'COMPANY_SUPPORT' | 'COMPANY_ACCOUNTS';
export type InstitutionRole = 'INSTITUTION_ADMIN' | 'TEACHER' | 'ACCOUNTANT' | 'WARDEN' | 'STAFF';
export type Role = CompanyRole | InstitutionRole;
export const COMPANY_ROLES: CompanyRole[] = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'COMPANY_SUPPORT', 'COMPANY_ACCOUNTS'];
export const isCompanyUser = (u: { roles: Role[] } | null | undefined) => !!u?.roles.some((r) => (COMPANY_ROLES as Role[]).includes(r));

export interface User {
  id: ID;
  name: string;
  email: string;
  phone?: string;
  roles: Role[];
  permissions: string[];
  status: 'ACTIVE' | 'INVITED' | 'DISABLED';
  institution?: Institution | null;
  lastLoginAt?: string;
  staffId?: ID | null;
  platform?: PlatformInfo | null;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}

/** A one-time SMS code was sent. otpToken identifies the attempt; devCode only appears in demo / local dev mode. */
export interface OtpChallenge { otpToken: string; phoneMasked?: string; resendAfter: number; expiresIn: number; devCode?: string; message?: string }
export interface OtpRequired extends OtpChallenge { otpRequired: true }
export type LoginResult = AuthResponse | OtpRequired;
export const isOtpRequired = (r: LoginResult): r is OtpRequired => 'otpRequired' in r && r.otpRequired === true;
export interface CaptchaImage { captchaId: string; image: string; expiresInSeconds: number }
export interface CaptchaAnswer { captchaId: string; captchaCode: string }
export interface InviteInfo { name: string; email: string; phoneMasked: string; roles: Role[]; kind: 'INVITE' | 'RESET'; organization: string }
export interface TeamMember { id: ID; name: string; email: string; phone?: string; roles: CompanyRole[]; status: 'ACTIVE' | 'INVITED' | 'DISABLED'; lastLoginAt?: string; createdAt?: string }

export interface AcademicYear { id: ID; name: string; startDate: string; endDate: string; isCurrent: boolean }
export interface Section { id: ID; name: string }
export interface ClassCourse { id: ID; name: string; displayOrder: number; sections: Section[]; studentCount?: number }
export interface Subject { id: ID; name: string; classId: ID }

export type StudentStatus = 'ACTIVE' | 'INACTIVE' | 'LEFT' | 'PASSED_OUT';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

export interface Guardian { id?: ID; relation: string; name: string; phone: string; email?: string; isPrimary: boolean }

export interface Student {
  id: ID;
  admissionNo: string;
  firstName: string;
  lastName: string;
  dob?: string;
  gender: Gender;
  phone?: string;
  email?: string;
  address?: string;
  schoolName?: string;
  photoUrl?: string | null;
  joinDate: string;
  status: StudentStatus;
  classId: ID;
  className?: string;
  sectionId?: ID | null;
  sectionName?: string;
  rollNo?: string;
  guardians: Guardian[];
  totalDue?: number;
  hostelBed?: string | null;
}

export interface TeacherAssignment { id: ID; classId: ID; className?: string; sectionId?: ID | null; subjectId?: ID | null; subjectName?: string }
export type StaffType = 'TEACHING' | 'NON_TEACHING';
export interface SalaryComponent { name: string; amount: number }
export interface SalaryStructure { basic: number; allowances: SalaryComponent[]; deductions: SalaryComponent[] }
export interface StaffShift { start: string; end: string; graceMinutes: number } // HH:mm
export interface Staff {
  id: ID;
  shift?: StaffShift | null;
  employeeCode: string;
  name: string;
  gender: Gender;
  phone: string;
  email: string;
  staffType: StaffType;
  designation: string;
  qualification?: string;
  joiningDate?: string;
  address?: string;
  emergencyContact?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'RESIGNED';
  loginStatus: 'NONE' | 'INVITED' | 'ACTIVE';
  loginRoles?: Role[];
  assignments: TeacherAssignment[];
  salary: SalaryStructure;
  leaveBalance?: Record<LeaveType, number>;
}

export type StaffAttendanceStatus = 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'LEAVE' | 'HOLIDAY';
export interface StaffAttendanceRow { staffId: ID; staffName: string; designation: string; status: StaffAttendanceStatus | null; checkIn?: string | null; checkOut?: string | null; note?: string; source?: 'ADMIN' | 'SELF' | 'LEAVE' | 'REQUEST' | 'HOLIDAY'; shift: StaffShift; lateMinutes?: number; workedMinutes?: number }
export interface StaffMonthSummary { staffId: ID; staffName: string; designation: string; present: number; late: number; absent: number; halfDay: number; leave: number; holiday: number; unmarked: number; days: Record<string, StaffAttendanceStatus | null> }

export type LeaveType = 'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID';
export interface LeaveRequest { id: ID; staffId: ID; staffName: string; type: LeaveType; fromDate: string; toDate: string; days: number; reason: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'; appliedAt: string; decidedBy?: string; decidedAt?: string; decisionNote?: string }

export type PayslipStatus = 'DRAFT' | 'FINALIZED' | 'PAID';
export interface Payslip {
  id: ID; month: string; staffId: ID; staffName: string; employeeCode: string; designation: string;
  workingDays: number; payableDays: number; presentDays: number; leaveDays: number; absentDays: number; halfDays: number; lateDays?: number; lateDeductionDays?: number;
  basic: number; allowances: SalaryComponent[]; deductions: SalaryComponent[]; gross: number; lopAmount: number;
  bonus: number; advanceDeduction: number; totalDeductions: number; net: number;
  status: PayslipStatus; paidOn?: string | null; paymentMode?: PaymentMode | null; paymentReference?: string | null; paidBy?: string | null; remarks?: string;
}
export interface PayrollSummary { month: string; payslips: Payslip[]; totals: { gross: number; deductions: number; net: number; paid: number; pending: number } }

export type StudentAttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE';
export interface StudentAttendanceRow { studentId: ID; name: string; admissionNo: string; rollNo?: string; gender?: Gender; photoUrl?: string | null; sectionName?: string; guardianName?: string; guardianPhone?: string; status: StudentAttendanceStatus | null; markedBy?: string; markedAt?: string }
export interface AttendanceDayStats { total: number; marked: number; present: number; absent: number; late: number; leave: number; percent: number | null; markedBy?: string; markedAt?: string }
export interface AttendanceGroup extends AttendanceDayStats { classId: ID; className: string; sectionId: ID | null; sectionName?: string }
export interface AttendanceAbsentee { studentId: ID; name: string; admissionNo: string; className: string; sectionName?: string; status: StudentAttendanceStatus; guardianName?: string; guardianPhone?: string }
export interface AttendanceOverview { date: string; holiday: string | null; weeklyOff: boolean; groups: AttendanceGroup[]; absentees: AttendanceAbsentee[]; totals: { classes: number; classesMarked: number; classesPartly: number; students: number; marked: number; present: number; absent: number; late: number; leave: number } }
export interface ClassDailyReport { classId: ID; className: string; sectionName?: string; month: string; days: (AttendanceDayStats & { date: string; holiday: string | null; weeklyOff: boolean })[]; students: (StudentAttendanceSummaryRow & { rollNo?: string })[] }
export interface StudentAttendanceSummaryRow { studentId: ID; name: string; admissionNo: string; present: number; absent: number; late: number; leave: number; marked: number; percent: number }

export interface Expense { id: ID; date: string; category: string; description: string; amount: number; paidTo?: string; mode: PaymentMode; reference?: string; createdBy: string; source?: 'MANUAL' | 'PAYROLL' }
export interface IncomeExpenseRow { month: string; income: number; expense: number; profit: number }

export interface Holiday { id: ID; date: string; name: string; type: 'HOLIDAY' | 'EVENT' }

export interface TimetableSlot {
  id: ID; classId: ID; className?: string; sectionId?: ID | null; sectionName?: string; subjectId?: ID | null; subjectName?: string;
  staffId?: ID | null; staffName?: string; dayOfWeek: number; startTime: string; endTime: string; room?: string; effectiveFrom?: string | null; effectiveTo?: string | null;
}
export type SessionStatus = 'SCHEDULED' | 'CANCELLED' | 'EXTRA' | 'RESCHEDULED';
export interface ClassSession {
  key: string; date: string; slotId?: ID | null; overrideId?: ID | null;
  classId: ID; className: string; sectionId?: ID | null; sectionName?: string; subjectId?: ID | null; subjectName?: string;
  staffId?: ID | null; staffName?: string; substitute?: boolean; startTime: string; endTime: string; room?: string;
  status: SessionStatus; note?: string; holiday?: string | null;
  conducted?: { at: string; by: string; lateMinutes: number; present: number; total: number } | null;
}
export type OverrideType = 'CANCEL' | 'EXTRA' | 'RESCHEDULE' | 'SUBSTITUTE';
export interface SessionOverrideInput { type: OverrideType; date: string; slotId?: ID | null; classId?: ID; sectionId?: ID | null; subjectId?: ID | null; staffId?: ID | null; startTime?: string; endTime?: string; room?: string; note?: string }
export interface SessionAttendance { session: ClassSession; rows: StudentAttendanceRow[] }

export type AttendanceRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export interface AttendanceRequest { id: ID; staffId: ID; staffName: string; date: string; requestedStatus: StaffAttendanceStatus; checkIn?: string | null; checkOut?: string | null; reason: string; status: AttendanceRequestStatus; appliedAt: string; decidedBy?: string; decidedAt?: string; decisionNote?: string }

export interface TrackSheetRow { id: ID; name: string; sub?: string; days: Record<string, string | null>; totals: Record<string, number>; percent: number }
export interface TrackSheet { type: 'STAFF' | 'STUDENT'; from: string; to: string; dates: string[]; holidays: Record<string, string>; rows: TrackSheetRow[]; retentionMonths: number; earliestAllowed: string }

export interface MyWorkspace {
  staff: Staff | null;
  today: { status: StaffAttendanceStatus | null; checkIn?: string | null; checkOut?: string | null; canSelfMark: boolean; lateMinutes?: number; holiday?: string | null };
  sessions: ClassSession[];
  requests: AttendanceRequest[];
  month: StaffMonthSummary | null;
  leaves: LeaveRequest[];
  payslips: Payslip[];
}

export type FeeFrequency = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY' | 'ONE_TIME' | 'AD_HOC';

export interface FeeHead { id: ID; name: string; frequency: FeeFrequency; active: boolean; system?: boolean }
export interface FeeStructureItem { feeHeadId: ID; feeHeadName?: string; amount: number; frequency: FeeFrequency; dueDay: number }
export interface FeeStructure { id: ID; name: string; classId: ID; className?: string; academicYearId: ID; items: FeeStructureItem[] }

export type ChargeSource = 'STRUCTURE' | 'ADHOC' | 'LATE_FEE' | 'HOSTEL';
export type ChargeStatus = 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELLED';

export interface FeeCharge {
  id: ID;
  studentId: ID;
  studentName?: string;
  feeHeadId: ID;
  feeHeadName: string;
  periodLabel?: string | null;
  description: string;
  amount: number;
  discountAmount: number;
  paidAmount: number;
  dueDate: string;
  source: ChargeSource;
  status: ChargeStatus;
  createdAt: string;
  createdBy?: string;
  cancelReason?: string;
}

export type PaymentMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'ONLINE';

export interface PaymentAllocation { chargeId: ID; description: string; amount: number }
export interface Payment {
  id: ID;
  receiptNo: string;
  studentId: ID;
  studentName: string;
  admissionNo?: string;
  className?: string;
  amount: number;
  mode: PaymentMode;
  referenceNo?: string;
  payerName?: string;
  paidOn: string;
  collectedBy: string;
  remarks?: string;
  status: 'ACTIVE' | 'VOID';
  voidReason?: string;
  allocations: PaymentAllocation[];
  advanceAmount?: number;
}

export interface LedgerEntry {
  id: ID;
  date: string;
  type: 'CHARGE' | 'DISCOUNT' | 'PAYMENT' | 'CANCELLED' | 'VOID';
  description: string;
  debit: number;
  credit: number;
  balance: number;
  refId: ID;
}

export interface StudentLedger {
  studentId: ID;
  totalCharged: number;
  totalDiscount: number;
  totalPaid: number;
  balance: number;
  entries: LedgerEntry[];
  openCharges: FeeCharge[];
}

export interface ChargePreviewRow { studentId: ID; studentName: string; admissionNo: string; feeHeadName: string; amount: number; alreadyExists: boolean }
export interface ChargePreview { rows: ChargePreviewRow[]; newCount: number; skippedCount: number; totalAmount: number }

export type HostelType = 'BOYS' | 'GIRLS' | 'COED';
/** A warden on duty for one hostel. Linked to a staff record when possible. */
export interface HostelWarden { id: ID; staffId?: ID | null; name: string; phone: string; role: 'WARDEN' | 'ASSISTANT' | 'NIGHT' | 'SECURITY'; duty?: string; gender?: Gender; isPrimary?: boolean }
export interface WardenContact extends HostelWarden { hostelId: ID; hostelName: string; hostelType: HostelType; address?: string }
export interface Hostel {
  id: ID; name: string; type: HostelType; address?: string; wardenName?: string; wardenPhone?: string; wardens?: HostelWarden[];
  floors: number; defaultRent: number; depositAmount: number; status: 'ACTIVE' | 'INACTIVE';
  totalBeds?: number; occupiedBeds?: number;
}
export type RoomType = 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'DORMITORY';
export interface BedOccupancy {
  allocationId: ID; studentId: ID; studentName: string; admissionNo: string; className?: string; phone?: string; gender?: Gender;
  guardianPhone?: string; startDate: string; plannedEndDate?: string | null; monthlyRent: number; deposit: number;
  charged: number; paid: number; due: number;
}
export interface Bed { id: ID; roomId: ID; label: string; status: 'AVAILABLE' | 'BLOCKED'; rentOverride?: number | null; occupancy?: BedOccupancy | null }
export interface Room {
  id: ID; hostelId: ID; floorNo: number; roomNo: string; roomType: RoomType; capacity: number;
  amenities: string[]; monthlyRent: number; status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE'; beds: Bed[];
}
export interface OccupancyMap {
  hostel: Hostel;
  rooms: Room[];
  stats: { totalBeds: number; occupied: number; vacant: number; blocked: number; endingSoon: number; overstay: number; occupancyPct: number; hostelDue: number };
  endingSoonDays: number;
}
export type AllocationStatus = 'ACTIVE' | 'ENDED' | 'TRANSFERRED' | 'CANCELLED';
export interface HostelAllocation {
  id: ID; studentId: ID; studentName: string; admissionNo: string; hostelId: ID; hostelName: string; roomId: ID;
  roomNo: string; bedId: ID; bedLabel: string; startDate: string; plannedEndDate?: string | null; actualEndDate?: string | null;
  monthlyRent: number; deposit: number; status: AllocationStatus; previousAllocationId?: ID | null; remarks?: string;
}

export interface DashboardStats {
  totalStudents: number;
  activeStudents: number;
  totalTeachers: number;
  todayCollection: number;
  monthCollection: number;
  totalOutstanding: number;
  overdueStudents: number;
  monthlyTrend: { month: string; amount: number }[];
  classOutstanding: { className: string; amount: number }[];
  modeSplit: { mode: string; amount: number }[];
  recentPayments: Payment[];
  hostel?: { totalBeds: number; occupied: number; endingSoon: number } | null;
  staff?: { total: number; presentToday: number; onLeaveToday: number; pendingLeaves: number } | null;
  expenses?: { thisMonth: number; incomeThisMonth: number } | null;
  studentAttendanceToday?: { marked: number; present: number } | null;
  today?: { holiday: string | null; classesTotal: number; classesMarked: number; notMarked: string[]; studentsTotal: number; marked: number; present: number; absent: number } | null;
  pending?: { leaves: number; corrections: number; testsAwaitingMarks: number; upcomingTests: number };
  newStudentsThisMonth?: number;
}

export interface DefaulterRow { studentId: ID; studentName: string; admissionNo: string; className: string; phone?: string; due: number; oldestDueDate: string; daysOverdue: number }
export interface CollectionReport { from: string; to: string; total: number; byMode: { mode: string; amount: number }[]; byHead: { head: string; amount: number }[]; payments: Payment[] }

export interface AuditLog { id: ID; at: string; userName: string; action: string; entity: string; entityId: ID; summary: string; ip?: string }

export interface StatementView {
  institution: PublicBranding & { address?: string; phone?: string };
  student: { name: string; admissionNo: string; className: string };
  generatedAt: string;
  charges: { description: string; dueDate: string; amount: number; discount: number; paid: number; balance: number }[];
  totals: { charged: number; discount: number; paid: number; due: number };
}

// ---------------------------------------------------------------- performance
export type AssessmentType = 'UNIT_TEST' | 'WEEKLY_TEST' | 'MONTHLY_TEST' | 'MID_TERM' | 'FINAL' | 'MOCK' | 'ASSIGNMENT' | 'OTHER';
export interface Assessment {
  id: ID; name: string; type: AssessmentType; classId: ID; className?: string; sectionId?: ID | null; sectionName?: string;
  subjectId?: ID | null; subjectName?: string; date: string; maxMarks: number; passMarks: number; description?: string;
  createdBy?: string; createdAt?: string;
  stats?: { entered: number; total: number; absent: number; average: number; highest: number; lowest: number; passPercent: number };
}
export interface ResultRow { studentId: ID; name: string; admissionNo: string; rollNo?: string; guardianPhone?: string; guardianName?: string; marks: number | null; absent: boolean; remark?: string; percent?: number | null; grade?: string; rank?: number | null }
export interface AssessmentResults { assessment: Assessment; rows: ResultRow[] }
export type RatingCriterion = 'UNDERSTANDING' | 'HOMEWORK' | 'PARTICIPATION' | 'DISCIPLINE' | 'BEHAVIOUR';
export interface StudentRating { id: ID; studentId: ID; period: string; scores: Record<RatingCriterion, number>; overall: number; comment?: string; ratedBy: string; ratedById?: string; createdAt: string }
export interface PerformanceTest { assessmentId: ID; name: string; type: AssessmentType; subjectName?: string; date: string; maxMarks: number; marks: number | null; absent: boolean; percent: number | null; grade: string; classAverage: number; rank: number | null; classSize: number; passed: boolean | null; remark?: string }
export interface SubjectPerformance { subjectName: string; tests: number; average: number; latest: number | null; change: number | null; grade: string }
export interface StudentPerformance {
  overall: { average: number | null; grade: string; testsTaken: number; testsMissed: number; classAverage: number | null; improvement: number | null; trend: 'UP' | 'DOWN' | 'STEADY' | 'NA'; bestSubject?: string; weakSubject?: string; rank?: number | null; classSize?: number };
  tests: PerformanceTest[];
  subjects: SubjectPerformance[];
  timeline: { date: string; label: string; percent: number | null; classAverage: number }[];
  ratings: StudentRating[];
  rating: { average: number | null; byCriterion: Record<RatingCriterion, number | null>; latest?: StudentRating };
  insights: string[];
}

// ---------------------------------------------------------------- company website (managed by the app owner)
export type SiteIcon = 'users' | 'wallet' | 'calendar' | 'bed' | 'chart' | 'shield' | 'message' | 'clock' | 'cloud' | 'smartphone' | 'file' | 'sparkles' | 'graduation' | 'headset' | 'code' | 'rocket' | 'globe' | 'zap';
export interface SiteTheme { primary: string; accent: string; dark: string; text: string; gradientFrom: string; gradientTo: string }
export interface SiteItem { id: ID; icon: SiteIcon; title: string; description: string; badge?: string; price?: string; active: boolean }
export interface SiteOffer {
  id: ID; title: string; description: string; code: string; discountPercent: number; extraFreeDays: number;
  validUntil?: string | null; active: boolean; highlight: boolean; planIds: ID[];
}
export interface SiteFaq { id: ID; q: string; a: string }
export interface SitePaymentDetails { upiId: string; payeeName: string; bankName: string; accountName: string; accountNumber: string; ifsc: string; instructions: string }
export interface SiteContent {
  theme: SiteTheme;
  announcement: { active: boolean; text: string };
  hero: { badge: string; title: string; highlight: string; subtitle: string; primaryCta: string; secondaryCta: string; stats: { value: string; label: string }[] };
  about: { title: string; body: string; points: string[] };
  servicesTitle: string; servicesSubtitle: string; services: SiteItem[];
  featuresTitle: string; featuresSubtitle: string; features: SiteItem[];
  pricingTitle: string; pricingSubtitle: string;
  offers: SiteOffer[];
  faqs: SiteFaq[];
  contact: { phone: string; whatsapp: string; email: string; address: string; hours: string };
  sections: { services: boolean; features: boolean; pricing: boolean; offers: boolean; faq: boolean; contact: boolean };
  payment: SitePaymentDetails;
  updatedAt?: string; updatedBy?: string;
}
export interface PublicPlan { id: ID; name: string; description?: string; modules: Module[]; monthlyPrice: number; yearlyPrice: number; maxStudents?: number | null; maxStaff?: number | null; trialDays: number; isDefault: boolean }
export interface PublicSite { site: Omit<SiteContent, 'payment'>; company: { name: string; address: string; email: string; phone: string; logoUrl?: string | null }; plans: PublicPlan[]; trialDays: number }

// ---------------------------------------------------------------- subscription billing (institution pays the app owner)
export type BillingStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export interface BillingQuote { planId: ID; planName: string; cycle: 'MONTHLY' | 'YEARLY'; periods: number; months: number; baseAmount: number; discountPercent: number; discount: number; gst: number; total: number; offerCode?: string; offerTitle?: string }
export interface BillingRequest extends BillingQuote {
  id: ID; institutionId: ID; institutionName?: string; institutionSlug?: string; status: BillingStatus;
  mode: 'UPI' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE'; reference: string; paidOn: string; payerName: string; note?: string;
  submittedBy: string; submittedAt: string; decidedBy?: string; decidedAt?: string; decisionNote?: string;
}
export interface BillingInfo { payment: SitePaymentDetails; plans: PublicPlan[]; offers: SiteOffer[]; requests: BillingRequest[]; gstPercent: number; companyName: string; supportPhone: string; supportEmail: string }

// ---------------------------------------------------------------- insights (day / week / month / year)
export type InsightPeriod = 'DAY' | 'WEEK' | 'MONTH' | 'YEAR';
export interface InsightKpis { studentAttendance: number | null; attendanceMarked: number; absences: number; classesHeld: number; classesScheduled: number; classesCancelled: number; tests: number; testAverage: number | null; upcomingTests: number; admissions: number; feesCollected: number; staffAttendance: number | null; staffLate: number; hostelCheckIns: number }
interface Pt { key: string; label: string; future: boolean }
export interface InsightStudentRow { studentId: ID; name: string; className: string; attendance: number | null; daysMarked: number; absent: number; testAverage: number | null; testsTaken: number }
export interface Insights {
  period: InsightPeriod; date: string; label: string; from: string; to: string; prevFrom: string; prevTo: string; isCurrent: boolean;
  kpis: InsightKpis; prev: InsightKpis;
  students?: {
    series: (Pt & { attendance: number | null; absent: number; held: number; cancelled: number; notTaken: number; upcoming: number; tests: number; testAverage: number | null; fees: number; admissions: number })[];
    totals: { active: number; absent: number; late: number; leave: number };
    byClass: { classId: ID; className: string; students: number; attendance: number | null; absent: number; scheduled: number; held: number; cancelled: number; upcoming: number; tests: number; testAverage: number | null }[];
    sessions: { key: string; className: string; sectionName?: string; subjectName?: string; staffName?: string; startTime: string; endTime: string; status: SessionStatus; conducted: ClassSession['conducted'] | null; note?: string }[];
    tests: { id: ID; name: string; type: AssessmentType; date: string; className?: string; subjectName?: string; maxMarks: number; upcoming: boolean; average: number | null; passPercent: number | null; entered: number; total: number }[];
    subjects: { name: string; tests: number; average: number | null }[];
    topStudents: InsightStudentRow[]; needHelp: InsightStudentRow[]; lowAttendance: InsightStudentRow[];
    outstanding: number | null; showFees: boolean;
  };
  staff?: {
    series: (Pt & { present: number; late: number; halfDay: number; absent: number; leave: number; attendance: number | null })[];
    totals: { staff: number; present: number; late: number; halfDay: number; absent: number; leave: number };
    people: { staffId: ID; name: string; designation: string; staffType: string; present: number; late: number; halfDay: number; absent: number; leave: number; marked: number; avgLateMinutes: number; classesScheduled: number; classesTaken: number; avgClassDelay: number | null }[];
    leaves: { applied: number; approvedDays: number; pending: number };
    payroll: { payslips: number; net: number; paid: number } | null;
  };
  hostel?: {
    series: (Pt & { occupied: number | null; occupancy: number | null; checkIns: number; checkOuts: number })[];
    totals: { beds: number; occupiedNow: number; checkIns: number; checkOuts: number; endingSoon: number; billed: number; due: number };
    hostels: { hostelId: ID; name: string; type: HostelType; beds: number; occupied: number; occupancy: number | null }[];
  };
}
