import { lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { RequireAuth, RequireModule, RequirePermission } from '@/auth/guards';
import { Spinner } from '@/components/ui';
import { P } from '@/lib/permissions';
import { HomeRedirect } from '@/features/auth/HomeRedirect';
import type { Module } from '@/types';

// Route-level code splitting: each page is its own chunk.
const L = (f: () => Promise<Record<string, ComponentType>>, name: string) => {
  const C = lazy(() => f().then((m) => ({ default: m[name]! })));
  return <Suspense fallback={<Spinner />}><C /></Suspense>;
};
const guard = (perm: string, el: ReactElement, module?: Module) => {
  const inner = <RequirePermission perm={perm}>{el}</RequirePermission>;
  return module ? <RequireModule module={module}>{inner}</RequireModule> : inner;
};

export const router = createBrowserRouter([
  { path: '/', element: L(() => import('@/features/landing/LandingPage'), 'LandingPage') },
  { path: '/home', element: <HomeRedirect /> },
  { path: '/login', element: L(() => import('@/features/auth/UnifiedLoginPage'), 'UnifiedLoginPage') },
  { path: '/login/institution', element: L(() => import('@/features/auth/FindInstitutionPage'), 'FindInstitutionPage') },
  { path: '/i/:slug/login', element: L(() => import('@/features/auth/LoginPage'), 'LoginPage') },
  { path: '/forgot-password', element: L(() => import('@/features/auth/ForgotPasswordPage'), 'ForgotPasswordPage') },
  { path: '/i/:slug/forgot-password', element: L(() => import('@/features/auth/ForgotPasswordPage'), 'ForgotPasswordPage') },
  { path: '/reset-password', element: L(() => import('@/features/auth/ResetPasswordPage'), 'ResetPasswordPage') },
  { path: '/accept-invite', element: L(() => import('@/features/auth/ResetPasswordPage'), 'AcceptInvitePage') },
  { path: '/register', element: L(() => import('@/features/onboarding/RegisterPage'), 'RegisterPage') },
  { path: '/statement/:token', element: L(() => import('@/features/public/StatementPage'), 'StatementPage') },
  { path: '/terms', element: L(() => import('@/features/public/LegalPages'), 'TermsPage') },
  { path: '/privacy', element: L(() => import('@/features/public/LegalPages'), 'PrivacyPage') },
  {
    path: '/app',
    element: <RequireAuth><AppLayout /></RequireAuth>,
    children: [
      { index: true, element: <Navigate to="dashboard" replace /> },
      { path: 'setup', element: guard(P.INSTITUTION_MANAGE, L(() => import('@/features/onboarding/SetupWizardPage'), 'SetupWizardPage')) },
      { path: 'dashboard', element: L(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage') },
      { path: 'insights', element: guard(P.DASHBOARD_VIEW, L(() => import('@/features/insights/InsightsPage'), 'InsightsPage')) },
      { path: 'me', element: guard(P.SELF_SERVICE, L(() => import('@/features/me/MyWorkspacePage'), 'MyWorkspacePage'), 'STAFF') },
      { path: 'me/payslips/:id', element: guard(P.SELF_SERVICE, L(() => import('@/features/payroll/PayslipPage'), 'PayslipPage'), 'PAYROLL') },

      { path: 'students', element: guard(P.STUDENT_VIEW, L(() => import('@/features/students/StudentsPage'), 'StudentsPage'), 'STUDENTS') },
      { path: 'students/:id', element: guard(P.STUDENT_VIEW, L(() => import('@/features/students/StudentDetailPage'), 'StudentDetailPage'), 'STUDENTS') },
      { path: 'schedule', element: <RequireModule module="STUDENTS"><RequirePermission any={[P.STUDENT_ATTENDANCE, P.ACADEMIC_MANAGE]}>{L(() => import('@/features/schedule/SchedulePage'), 'SchedulePage')}</RequirePermission></RequireModule> },
      { path: 'exams', element: guard(P.EXAM_MANAGE, L(() => import('@/features/performance/ExamsPage'), 'ExamsPage'), 'STUDENTS') },
      { path: 'attendance', element: guard(P.STUDENT_ATTENDANCE, L(() => import('@/features/attendance/StudentAttendancePage'), 'StudentAttendancePage'), 'STUDENTS') },
      { path: 'attendance/class/:classId', element: guard(P.STUDENT_ATTENDANCE, L(() => import('@/features/attendance/ClassAttendancePage'), 'ClassAttendancePage'), 'STUDENTS') },
      { path: 'academic', element: guard(P.ACADEMIC_MANAGE, L(() => import('@/features/academic/AcademicPage'), 'AcademicPage'), 'STUDENTS') },

      { path: 'fees/setup', element: guard(P.FEE_SETUP, L(() => import('@/features/fees/FeeSetupPage'), 'FeeSetupPage'), 'FEES') },
      { path: 'fees/generate', element: guard(P.FEE_GENERATE, L(() => import('@/features/fees/GenerateChargesPage'), 'GenerateChargesPage'), 'FEES') },
      { path: 'payments', element: guard(P.PAYMENT_VIEW, L(() => import('@/features/payments/PaymentsPage'), 'PaymentsPage'), 'FEES') },
      { path: 'payments/collect', element: guard(P.PAYMENT_RECORD, L(() => import('@/features/payments/CollectPaymentPage'), 'CollectPaymentPage'), 'FEES') },
      { path: 'payments/:id/receipt', element: guard(P.PAYMENT_VIEW, L(() => import('@/features/payments/ReceiptPage'), 'ReceiptPage'), 'FEES') },

      { path: 'staff', element: guard(P.STAFF_VIEW, L(() => import('@/features/staff/StaffPage'), 'StaffPage'), 'STAFF') },
      { path: 'staff/:id', element: guard(P.STAFF_VIEW, L(() => import('@/features/staff/StaffDetailPage'), 'StaffDetailPage'), 'STAFF') },
      { path: 'staff/attendance', element: <RequireModule module="STAFF"><RequirePermission any={[P.STAFF_ATTENDANCE, P.LEAVE_APPROVE]}>{L(() => import('@/features/staff/StaffAttendancePage'), 'StaffAttendancePage')}</RequirePermission></RequireModule> },
      { path: 'payroll', element: guard(P.PAYROLL_VIEW, L(() => import('@/features/payroll/PayrollPage'), 'PayrollPage'), 'PAYROLL') },
      { path: 'payroll/payslips/:id', element: guard(P.PAYROLL_VIEW, L(() => import('@/features/payroll/PayslipPage'), 'PayslipPage'), 'PAYROLL') },

      { path: 'hostel', element: guard(P.HOSTEL_VIEW, L(() => import('@/features/hostel/HostelDashboardPage'), 'HostelDashboardPage'), 'HOSTEL') },
      { path: 'hostel/allocations', element: guard(P.HOSTEL_VIEW, L(() => import('@/features/hostel/AllocationsPage'), 'AllocationsPage'), 'HOSTEL') },
      { path: 'hostel/setup', element: guard(P.HOSTEL_MANAGE, L(() => import('@/features/hostel/HostelSetupPage'), 'HostelSetupPage'), 'HOSTEL') },

      { path: 'expenses', element: guard(P.EXPENSE_VIEW, L(() => import('@/features/expenses/ExpensesPage'), 'ExpensesPage'), 'EXPENSES') },
      { path: 'reports', element: <RequirePermission any={[P.REPORT_VIEW, P.EXPENSE_VIEW]}>{L(() => import('@/features/reports/ReportsPage'), 'ReportsPage')}</RequirePermission> },
      { path: 'audit', element: guard(P.AUDIT_VIEW, L(() => import('@/features/audit/AuditLogPage'), 'AuditLogPage')) },
      { path: 'settings', element: L(() => import('@/features/settings/SettingsPage'), 'SettingsPage') },

      { path: 'platform', element: guard(P.PLATFORM_VIEW, L(() => import('@/features/platform/PlatformDashboardPage'), 'PlatformDashboardPage')) },
      { path: 'platform/institutions', element: guard(P.PLATFORM_VIEW, L(() => import('@/features/platform/InstitutionsPage'), 'InstitutionsPage')) },
      { path: 'platform/institutions/:id', element: guard(P.PLATFORM_VIEW, L(() => import('@/features/platform/InstitutionDetailPage'), 'InstitutionDetailPage')) },
      { path: 'platform/plans', element: guard(P.PLATFORM_ADMIN, L(() => import('@/features/platform/PlansPage'), 'PlansPage')) },
      { path: 'platform/settings', element: guard(P.PLATFORM_ADMIN, L(() => import('@/features/platform/PlatformSettingsPage'), 'PlatformSettingsPage')) },
      { path: 'platform/website', element: guard(P.PLATFORM_ADMIN, L(() => import('@/features/platform/WebsiteEditorPage'), 'WebsiteEditorPage')) },
      { path: 'platform/team', element: guard(P.PLATFORM_TEAM, L(() => import('@/features/platform/TeamPage'), 'TeamPage')) },
      { path: 'platform/payments', element: guard(P.PLATFORM_BILLING, L(() => import('@/features/platform/SubscriptionPaymentsPage'), 'SubscriptionPaymentsPage')) },
      { path: '*', element: L(() => import('@/features/public/NotFoundPage'), 'NotFoundPage') },
    ],
  },
  { path: '*', element: L(() => import('@/features/public/NotFoundPage'), 'NotFoundPage') },
]);
