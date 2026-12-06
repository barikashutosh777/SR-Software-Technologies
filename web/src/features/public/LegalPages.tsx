import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { COMPANY } from '@/config/company';
import { env } from '@/config/env';

/** DRAFT legal pages. Have a lawyer review them before launch. */
function LegalLayout({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <article className="mx-auto max-w-3xl rounded-xl bg-white p-8 shadow-sm">
        <Link to="/" className="text-sm text-brand hover:underline">← {env.appName}</Link>
        <h1 className="mt-4 text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-xs text-slate-500">Last updated {updated} · {COMPANY.name}, {COMPANY.address}</p>
        <div className="prose-sm mt-6 space-y-4 text-sm leading-relaxed text-slate-700 [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc">{children}</div>
      </article>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalLayout title="Terms of Service" updated="December 2026">
      <p>These terms govern the use of {env.appName} (the "Service"), provided by {COMPANY.name} ("we", "us") to schools, colleges, coaching and tuition institutes and hostels ("Institution", "you").</p>
      <h2>1. Accounts</h2>
      <p>The Institution is responsible for its users, their roles, and keeping passwords confidential. Each user acts on behalf of the Institution.</p>
      <h2>2. Plans, free periods and renewal</h2>
      <ul><li>Each Institution receives the modules included in its plan. We may offer free periods (for example 2 or 3 months) at our discretion.</li><li>When a plan expires, data stays available in read-only mode. Changes resume after renewal.</li><li>We may deactivate an account for non-payment or misuse after notice. Deactivation never deletes data immediately.</li></ul>
      <h2>3. Fees collected by the Institution</h2>
      <p>The Service only records fees, payments and salaries that the Institution collects or pays through its own channels. We do not collect, hold or transfer money on behalf of any Institution.</p>
      <h2>4. Data ownership</h2>
      <p>All data entered by the Institution belongs to the Institution. The Institution can export it at any time. We process it only to provide the Service (see the Privacy Policy and the Data Processing Agreement).</p>
      <h2>5. Acceptable use</h2>
      <p>You will not upload unlawful content, attempt to access other Institutions' data, or disrupt the Service.</p>
      <h2>6. Availability and liability</h2>
      <p>We aim for high availability but do not guarantee uninterrupted service. To the extent permitted by law, our liability is limited to the fees paid by the Institution in the previous 12 months.</p>
      <h2>7. Termination</h2>
      <p>You may stop using the Service at any time. On request after termination, we provide an export of your data and then delete it within a reasonable period, except where retention is required by law.</p>
      <h2>8. Governing law</h2>
      <p>These terms are governed by the laws of India. Courts at {COMPANY.jurisdiction} have jurisdiction.</p>
      <h2>Contact</h2>
      <p>{COMPANY.name}, {COMPANY.address}. Email: {COMPANY.email}. Phone: {COMPANY.phone}.</p>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy" updated="December 2026">
      <p>This policy explains how personal data is handled in {env.appName}. Under India's Digital Personal Data Protection Act, 2023, the <b>Institution</b> using the Service is the Data Fiduciary for its students', parents' and staff members' data, and <b>{COMPANY.name}</b> acts as its Data Processor.</p>
      <h2>Data we process for Institutions</h2>
      <ul><li>Students and guardians: names, contact details, class, attendance, fee records, hostel stays.</li><li>Staff: profile, attendance, leave, salary and payslips.</li><li>Users: login email, role, activity logs for security and audit.</li></ul>
      <h2>Children's data</h2>
      <p>Most students are minors. Institutions are responsible for informing parents and obtaining consent where required by law. We do not use students' data for advertising, profiling or behavioural tracking, and we do not sell any personal data.</p>
      <h2>Security</h2>
      <ul><li>Encrypted connections (HTTPS), hashed passwords, role-based access and complete separation between Institutions.</li><li>Audit logs of changes and logins, retained as required by law.</li><li>Regular encrypted backups.</li></ul>
      <h2>Retention and deletion</h2>
      <p>Data is kept while the Institution uses the Service. Institutions can export their data at any time and request deletion. Financial records may be retained where the law requires.</p>
      <h2>Your rights</h2>
      <p>Students, parents and staff can request access, correction or erasure of their data through their Institution. You may also contact us at {COMPANY.email}.</p>
      <h2>Data breaches</h2>
      <p>If a personal data breach occurs, we inform the affected Institutions without delay so they and we can meet our legal reporting obligations.</p>
      <h2>Grievance contact</h2>
      <p>{COMPANY.name}, {COMPANY.address}. Email: {COMPANY.email}.</p>
    </LegalLayout>
  );
}
