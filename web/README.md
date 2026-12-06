# TuitionHub Web (Frontend) · by SR Software Technologies

Production-ready React frontend for **TuitionHub**, a multi-institution SaaS by **SR Software Technologies**
(Peenya 2nd Stage, Bengaluru 560058). Schools, colleges, coaching and tuition institutes and hostels manage:
- students and student attendance
- fees and payment recording
- teachers and staff: attendance, leave, salary and payroll
- multiple hostels
- expenses and reports

Each institution sees its own logo, banner and colours, and only the **modules the app owner enables for it**.

**Stack:** React 18 · TypeScript (strict) · Vite 5 · Tailwind CSS · TanStack Query · React Router 7 · React Hook Form + Zod 4 · Recharts · Axios

> Online payment gateways are intentionally **not** part of the app. Institutions collect fees and pay salaries through their own channels. The app records each payment: who paid, the mode and an optional UTR/reference.

---

## 1. Quick start

```bash
npm install
npm run dev          # http://localhost:5173  (demo mode: no backend needed)
```

Needs **Node.js 20.19 or newer** (Vite 7).

### The public journey
1. **`/`**: company home page (3D hero, about, services & charges, features, offers with countdown, pricing, FAQ, contact, WhatsApp button). Everything on it is edited by the app owner in **Website & Offers**.
2. **Join as institution** (`/register`): choose a plan, optional offer code (e.g. `EXTRA15` = 15 extra free days), fill details. The account is created on a **30-day free trial** and the owner is signed in straight into the setup wizard.
3. **During the trial**: a live countdown (days : hours : minutes : seconds) shows in the top bar and in Settings > Plan; from 7 days before the end an amber bar with "Choose plan" appears.
4. **After the trial**: the app becomes read-only and the **payment popup** opens by itself (once per session; always available from "Pay now"). The institution picks a plan and duration, applies an offer code, pays by **UPI (QR code with the exact amount) or bank transfer**, and submits the UTR.
5. **App owner** checks the UTR in Subscription Payments and approves: the plan starts immediately. Reject needs a reason, which the institution sees.

### One login for everyone
**`/login`**: everyone signs in with email + password, including the app owner, who lands in the owner console. If an email exists in two institutions, the user picks one. Branded pages `/i/<code>/login` still work, and `/login/institution` asks for the institution code. (A separate, stronger entrance for the app owner, e.g. 2-step verification or IP allow-list, can be added later without changing this page.)

`.env.development` sets `VITE_USE_MOCK=true`, so the app runs on a **built-in demo API** inside the browser with sample data.
Every demo password is **Admin@123**.

| Login page | Email | Who / what it shows |
|---|---|---|
| `/login` (or `/i/platform/login`) | super@tuitionhub.test | **App owner (SR Software Technologies)**: institutions, plans, modules, free months, extend trial, subscription payments, Website & Offers |
| `/i/sunrise-academy/login` | admin@sunrise.test | **Institution owner**, Complete Suite (all modules, 2 hostels) |
| `/i/sunrise-academy/login` | accounts@sunrise.test | Accountant: fees, payments, payroll, expenses, reports |
| `/i/sunrise-academy/login` | teacher@sunrise.test | Teacher: assigned classes, student attendance, own workspace |
| `/i/sunrise-academy/login` | warden@sunrise.test | Warden: hostels |
| `/i/sunrise-academy/login` | staff@sunrise.test | **Employee**: only My Workspace (check-in, leave, payslips) |
| `/i/greenfield-coaching/login` | admin@greenfield.test | "Student & Fees" plan on free trial (12 days left) |
| `/i/lotus-hostel/login` | admin@lotus.test | **Hostel-only** plan (2 named girls' hostels) |
| `/i/zenith-classes/login` | admin@zenith.test | **Expired** plan: read-only mode, the payment popup opens on login |

Any email above also works on the single `/login` page.

Demo data lives in your browser's localStorage. Reset it from **Settings → Demo data**.

Connect to the real Spring Boot API:

```bash
cp .env.example .env.local   # VITE_API_BASE_URL=http://localhost:8080/api/v1, VITE_USE_MOCK=false
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check + production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint (blocks `eval`, `new Function`, `dangerouslySetInnerHTML`) |
| `npm audit --omit=dev` | Dependency check (0 known vulnerabilities at delivery) |

---

## 2. Who can do what

### App owner: SR Software Technologies (`/app/platform`)
- **Owner dashboard:** institutions by status, estimated monthly revenue, module adoption, signups, and an "expiring soon" follow-up list.
- **Institutions:** search and filter by status or module. **Add an institution** yourself (the owner gets an activation link).
- **Per institution:**
  - **Activate / deactivate** with a reason. Deactivating signs out all of its users immediately; no data is deleted.
  - **Plan & modules:** pick a plan, or switch any module on or off for this institution only. For example sell *only* student management, *only* staff & payroll, or *only* hostel.
  - **Validity:** set the valid-until date, mark a period as free/trial, and set student/staff limits.
  - **Give free months:** 1, 2, 3, 6 or 12, or any custom number, with a note (e.g. "Diwali offer").
  - **Record a subscription payment** (amount, months, mode, optional UTR). This extends validity.
  - Reset the owner's password, **export all of the institution's data**, and view the full **subscription history**.
- **Plans & modules:** create any package (modules, monthly/yearly price, free days, limits). Mark one as the **default for new self-registrations**; for example, the "Launch Offer" gives 3 months free.
- **Company settings:** company name, address, logo, support phone and email (shown inside every institution's app), the default plan and free days for new sign-ups, and an **announcement banner** to all institutions.

### Modules (what you sell)

| Module | Includes | Requires |
|---|---|---|
| Student management | Students, guardians, classes, sections, subjects, **student attendance** | - |
| Fees & payments | Fee heads/structures, charges, **payment recording (paid by + optional UTR)**, receipts, statements, defaulters | Students |
| Staff & teachers | Staff profiles, class assignments, **staff attendance**, **leave management**, employee self-service | - |
| Salary & payroll | Salary structures, monthly payroll from attendance (loss of pay), bonus/advance, payslips, salary history | Staff |
| Hostel management | **Multiple named hostels**, rooms, beds, colour-coded bed map with **boy/girl dots**, allocations, transfer, vacate | Students |
| Expenses & accounts | Expense book, salaries added automatically from payroll, income vs expense, profit | - |

When a module is off, its menu items disappear and the API rejects its endpoints. Data entered earlier is kept.
When a plan **expires**, the institution can still log in and **view** everything, but changes are paused until renewal.

### Institution owner (Admin)
Everything inside the institution, for the modules in its plan:
- branding
- users & roles
- preferences: weekly off days, self check-in, payroll rules, receipt prefix
- **My plan & data**: what's included, renewal contact, full data export
- audit log

### Employees
Staff are given a login with one or more roles:

| Role | Access |
|---|---|
| Employee (`STAFF`) | **My Workspace only**: check in/out, own attendance calendar, apply/cancel leave, leave balance, own payslips |
| Teacher | Students of assigned classes, student attendance, plus My Workspace |
| Accountant | Fees, payments, payroll, expenses, reports, plus My Workspace |
| Warden | Hostels and allocations, plus My Workspace |
| Admin | Everything |

---

## 1b. Phones and tablets
Built mobile-first for phone users (tested at 360, 390 and 768 px wide, plus desktop):
- **Tables become cards on phones** automatically (`DataTable`); a column can choose `mobile: 'title' | 'row' | 'full' | 'actions' | 'hide'`.
- **Popups are bottom sheets** on phones, with the buttons always visible; side panels go full screen.
- **Bottom navigation bar** with the 4 most useful pages for the signed-in role + "More" (full menu).
- Top bar shows the institution logo and name; banners shrink to 2 lines; tabs scroll sideways.
- Text boxes are 16px on phones so iPhone Safari does not zoom in; layout uses `100dvh` and respects the notch / home bar (`safe-area-inset`).
- **Add to Home screen**: `manifest.webmanifest` + icons, so the app opens full screen like an installed app on Android and iPhone.

## 1c. Dashboard and student attendance
- **Dashboard** is in sections: quick-action tiles (Mark attendance, Collect fee, Add student...), **Needs your attention** (classes not marked today, leave/correction requests, tests waiting for marks, overdue fees, hostel stays ending), **Today**, **Students**, **Fees** (one chart card with tabs: last 6 months / by mode / due by class, plus recent payments), **Staff & expenses**, **Hostel** with warden contacts. Only modules in the plan and pages the user may open are shown.
- **Student attendance** (`/app/attendance`): pick a day (‹ date ›), see one **card per class and section** with its state (marked / partly / not marked), present %, absent count and who marked it. Filter "Not marked", search. **Day report** tab: class-wise numbers for the day + list of absent / on-leave students with WhatsApp to parents, export and print.
- **Class page** (`/app/attendance/class/:classId?section=&date=`): section chips, then tabs
  - **Mark attendance**: big P / A / L / Lv buttons, "Rest present", search, undo, unsaved-changes bar, then a list to WhatsApp parents of absent students
  - **Students**: add (class and section filled in), edit, delete students of this class
  - **Daily report**: month picker, present-% chart, day-by-day table (tap a day to open it), student-wise totals with students below 75% flagged, CSV export
  - **Track sheet**: the full grid for the retention period
- Endpoints: `GET /student-attendance/overview?date` · `GET /student-attendance/daily-report?classId&sectionId&month` · `GET/PUT /student-attendance` now also return/store who marked and when, and attendance older than the retention period cannot be changed.

## 1d. Insights (day / week / month / year)
`/app/insights` (menu "Insights", also linked from the dashboard): one wide view of the institution.
- **Period switch** Day / Week / Month / Year with ‹ › arrows and a jump back to "this week/month/year"; optional **class filter**.
- **Headline numbers** with arrows against the previous period. While a period is still running it is compared with the *same number of days* of the previous period, so a half-finished week is not compared with a full one.
  Student attendance %, classes held / scheduled (and cancelled), test average % (tests done and upcoming), new admissions, fees collected, staff attendance % (late marks), hostel beds used.
- **Overview**: attendance % (students vs staff), classes held / attendance not taken / upcoming / cancelled, tests and average score, fees collected (or admissions), hostel occupancy, class-by-class table.
- **Students & classes**: on a Day, the full class timetable with what was held, late starts and cancellations; class-by-class attendance, classes held, tests and averages; every test in the period with average, pass % and marks pending; average by subject; top performers, students below 50% and students below 75% attendance.
- **Teachers & staff**: present / late / half day / absent / leave per day, leave and salary totals, and per person: attendance, late minutes, classes taken vs scheduled and average class delay (minutes after the timetable they actually started).
- **Hostel**: occupied beds over time, check-ins and check-outs, each hostel's occupancy, hostel fees billed and dues.
- Sections follow the plan's modules and the user's permissions (fees only with Reports access, staff only with Staff attendance access, hostel only with Hostel access).
- Endpoint: `GET /insights?period=DAY|WEEK|MONTH|YEAR&date=YYYY-MM-DD&classId=` (for the backend, build it from SQL `GROUP BY date_trunc` queries on the same tables; cache per institution + period for a few minutes).

## 2a. App owner: website, offers and payments
- **Website & Offers** (`/app/platform/website`): theme presets or exact colours (main, accent, dark background, text, gradient), announcement bar, hero text and buttons, numbers, about text, section titles, show/hide each section, **offers** (code, % discount, extra free days, valid-until date with countdown, highlight, which plans), **feature sections** and **services & charges** (icon, title, text, badge like "New", price text, show/hide, reorder), FAQ, contact details, and **your UPI ID and bank details** (only shown inside the app's payment popup). Live preview; Save & publish makes it live at once.
- **Subscription Payments** (`/app/platform/payments`): waiting / approved / rejected, approve or reject with a reason. The owner dashboard shows how many are waiting.
- **Extend free trial** on any institution's page: add 7/15/30/45/60 or any number of free days for that institution only. **Give free months** still exists for longer offers.
- **Company Settings**: free days for new institutions (default 30), GST % on subscriptions (keep 0 until you have a GSTIN; then 18).
- Offer codes are checked on the server at signup and at payment; amounts are always recalculated on the server, never taken from the browser.

## 2b. Feature list (all modules)

- **Branding:** each institution's own login page `/i/<code>/login`, logo, banner, colours, favicon, receipts and statements.
- **Onboarding:** self-registration (honeypot against bots), then a setup wizard that only shows the steps for the institution's modules.
- **Students:**
  - class-wise onboarding, guardians, photo, CSV import/export
  - **Student 360 page:** fee ledger, dues, payments, profile, attendance and hostel history
- **Student attendance:** class/section/date marking (Present/Absent/Late/Leave), monthly % report, low-attendance highlight.
- **Fees:**
  - fee heads and structures; generate monthly/term charges with a preview (never double-bills)
  - ad-hoc fees with a description, discounts, cancel with a reason
- **Payments:**
  - **Paid by** (one-click guardian names), mode, **optional UTR/reference**, full or partial with any extra kept as advance credit
  - printable receipt; a wrong payment is voided with a reason, never deleted
- **Statements:** emailed, or a secure expiring link for parents.
- **Staff:**
  - profiles, teacher class/subject assignments, login invites with roles, salary structure, leave balances
  - resigned staff keep their full history
- **Staff attendance:** daily marking (Present / Late / Half day / Absent / Leave / Holiday) with check-in and check-out times, a real calendar date picker (past days within the retention window, future dates for planned leave or holiday), monthly register grid, self check-in/out, approved leave fills attendance automatically.
  - **Shift timings:** a default shift for the institution (Settings) plus an optional custom shift per staff member (set while onboarding or changed any time). Check-in after start + grace is marked LATE automatically.
  - **Late rule:** every N late marks in a month = half a day loss of pay (configurable, can be turned off).
  - **Correction requests:** employees ask for a fix (forgot to check in, etc.) for the last 30 days; the admin approves or rejects.
- **Timetable & calendar (`/app/schedule`):**
  - weekly timetable with several classes per day at different times, multi-day add, room, effective from/to dates
  - clash checks for the same class, teacher and room
  - month calendar with real dates (past and future): cancel, reschedule, substitute teacher or add an extra class for one date
  - holidays and events; a holiday cancels classes and is paid for staff
  - class-wise (period) attendance with the actual start time; it fills the daily register when that is empty
- **WhatsApp & call on every profile:** students, parents/guardians, staff, hostel wardens and (for the app owner) institutions. One click opens WhatsApp (app on phone, WhatsApp Web on computer) with a ready message; ready templates for fee reminder, absent today, parent meeting, test result and progress report. Uses free `wa.me` links, so no WhatsApp Business API cost.
- **Student performance (`/app/exams` and the Performance tab on each student):**
  - tests for any date (unit, weekly, monthly, mid-term, final, mock, assignment) with max and pass marks
  - class-wise marks entry with half marks, absent, remarks, live average/high/low/pass %, grade distribution, ranks, CSV export, and a WhatsApp button per parent with the result
  - per student: overall % and grade, class rank, improvement in points with trend, month-by-month chart against the class average, subject-wise averages and change, every test with class average and rank, automatic summary
  - monthly teacher ratings (1-5 stars) for understanding, homework, participation, discipline and behaviour, with a comment; "Send report to parent" on WhatsApp and print
  - teachers can only create tests and rate students of their assigned classes
- **Hostel wardens:** several wardens per hostel (in charge, assistant, night, security) with duty timing, picked from staff or typed in. Their cards with Call and WhatsApp show on the hostel dashboard, the dashboard, My Workspace (every employee) and the student's Hostel tab.
- **Track sheets:** day-by-day attendance grid for staff and students over any range inside the retention window (default 6 months), with totals and %, CSV export and print.
- **Leave:** employees apply; admins approve or reject; balances update; unpaid leave becomes loss of pay.
- **Payroll:**
  - one click calculates every salary from attendance
  - bonus and advance recovery, then finalise (locks it), then mark paid (mode + optional UTR)
  - printable payslip; salary history per staff member; paid salaries are added to Expenses
- **Hostels:**
  - multiple named hostels (boys/girls/co-ed) with occupancy cards
  - bed map: green = vacant, red = occupied, yellow = stay ends soon, dark red "!" = overstay, grey = blocked
  - **green dot = boy, pink dot = girl**
  - bed panel with stay period and days left; allocate, transfer, extend, vacate; bulk room creation
- **Expenses:** categories, paid to, mode/UTR, income-vs-expense chart, profit report, CSV export.
- **Reports:** defaulters (with reminders), collections day book, income vs expense.
- **History of everything:** an append-only **audit log** of every change, plus subscription history for the app owner.
- **Legal:** draft Terms of Service and Privacy Policy at `/terms` and `/privacy` (have a lawyer review them).

## 3. Security (frontend side)

| Area | What is done |
|---|---|
| Tokens | Access token **only in memory** (never in localStorage). Refresh token is expected as an **HttpOnly, Secure, SameSite=Strict cookie** set by the API. The session is restored on reload through `/auth/refresh`. |
| Token refresh | Single-flight refresh on 401, so many parallel requests trigger one refresh. A failed refresh leads to a clean logout. |
| Logout | Clears the token and **all cached data** (so no data leaks between tenants on a shared PC), and signs out every open tab (BroadcastChannel). |
| Idle timeout | Automatic sign-out after `VITE_IDLE_TIMEOUT_MINUTES` without activity. |
| CSRF | Axios sends `X-XSRF-TOKEN` from the `XSRF-TOKEN` cookie (Spring `CookieCsrfTokenRepository`), plus `X-Requested-With`. |
| XSS | React escaping only. `dangerouslySetInnerHTML` is **banned by lint**. Image URLs are passed through `safeImageUrl` (https / same-origin only), and branding colours are validated before being written to CSS variables. Strict **Content-Security-Policy** headers are shipped. |
| Authorization | Route guards plus permission checks on every action button. **The API must enforce the same permissions and the tenant on every request.** The UI is never trusted. |
| Input validation | Zod schemas on every form (phone, email, amounts, dates, password policy), with limits on lengths, file types and file sizes. |
| Payments | An `Idempotency-Key` header per submit stops double-click duplicate payments. Voiding needs a written reason. |
| Uploads | Type and size are checked (images: PNG/JPG/WEBP, 1–3 MB). The server must re-validate them and scan files. |
| Open redirect | The post-login redirect only allows internal paths (`safeRedirect`). |
| CSV export | Formula-injection safe (`=`, `+`, `-` and `@` are escaped). |
| Enumeration | Login and forgot-password show generic messages. The 429 lockout is handled. |
| Headers | `vercel.json`, `public/_headers` (Netlify/Cloudflare) and `nginx.conf` set CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy. |
| Builds | No source maps in production. Env vars are validated at start-up. The demo API is code-split and never loads when `VITE_USE_MOCK=false`. |

> **Before going live:** set your real support email and phone in `src/config/company.ts` (public pages) and in App Owner → Company Settings. Then replace `https://api.example.com` in the CSP of `vercel.json`, `public/_headers` and `nginx.conf` with your real API domain.

---

## 4. Project structure

```
src/
  api/            REST clients, one per backend module (auth, students, fees, payments, hostel, ...)
  auth/           AuthProvider (session, permissions, idle timeout), route guards
  components/     ui/ (Button, Modal, DataTable, Field, Toast, ...), layout/, Logo, ErrorBoundary
  config/env.ts   validated environment variables
  features/       one folder per module: dashboard, students, teachers, academic, fees,
                  payments, hostel, reports, settings, audit, platform, onboarding, auth, public
  lib/            http (axios + refresh), security helpers, formatting, permissions, bed colour rules
  mock/           DEMO ONLY in-browser API mirroring the backend contract (VITE_USE_MOCK=true)
  theme/          institution branding -> CSS variables
  types/          TypeScript models shared with the backend DTOs
```

---

## 5. Backend API contract (Spring Boot)

Base path `/api/v1`. JSON. Errors are **RFC 7807 ProblemDetail**: `{ title, status, detail, errors: { field: message } }`.
Lists are paged as `{ content, page, size, totalElements, totalPages }`. The tenant always comes **from the JWT, never from the request**.
`src/mock/server.ts` is a working reference implementation of every endpoint and its rules (validation, tenant checks, permissions).

| Module | Endpoints |
|---|---|
| Auth | `POST /auth/login {institutionSlug,email,password}` → `{accessToken,user}` + sets refresh cookie · `POST /auth/refresh` · `GET /auth/me` · `POST /auth/logout` · `POST /auth/forgot-password` · `POST /auth/reset-password` · `POST /auth/accept-invite` · `POST /auth/change-password` |
| Public | `GET /public/institutions/{slug}/branding` · `POST /public/institutions/register` · `GET /public/statements/{token}` |
| Institution | `GET/PUT /institution/profile` · `PUT /institution/branding` · `POST /institution/branding/{logo|banner}` (multipart) · `PUT /institution/settings` · `POST /institution/setup-step` |
| Academic | CRUD `/academic-years`, `/classes`, `/classes/{id}/sections`, `/subjects` |
| Students | `GET /students?q&classId&status&feeDue&page&size` · CRUD `/students` · `GET /students/{id}/ledger` · `POST /students/{id}/photo` · `POST /students/{id}/statement/send` · `POST /students/import` |
| Fees | CRUD `/fee-heads`, `/fee-structures` · `POST /fee-charges/generate?preview=true|false` · `POST /fee-charges` (ad-hoc) · `PATCH /fee-charges/{id}/cancel` · `PATCH /fee-charges/{id}/discount` |
| Payments | `GET /payments?from&to&mode&status&q&studentId` · `GET /payments/{id}` · `POST /payments {studentId, amount, mode, payerName?, referenceNo?, paidOn, ...}` (header `Idempotency-Key`) · `POST /payments/{id}/void` · `POST /payments/{id}/email-receipt` |
| Hostel | CRUD `/hostels`, `/hostels/{id}/rooms`, `/rooms/{id}/beds` · `POST /hostels/{id}/rooms/bulk` · `GET /hostels/{id}/occupancy-map` · `GET/POST /hostel-allocations` · `POST /hostel-allocations/{id}/transfer|extend|vacate|cancel` · `GET /students/{id}/hostel-allocations` |
| Reports | `GET /reports/dashboard` · `GET /reports/defaulters` · `POST /reports/defaulters/remind` · `GET /reports/collections?from&to` |
| Users / audit | CRUD `/users` · `GET /audit-logs` |
| Staff | CRUD `/staff` · `POST /staff/{id}/invite {roles}` · `POST/DELETE /staff/{id}/assignments` · `GET /staff/{id}/payslips` |
| Staff attendance & leave | `GET/PUT /staff-attendance?date` · `GET /staff-attendance/summary?month` · `GET /leaves?status` · `POST /leaves/{id}/decision` |
| Payroll | `GET /payroll?month` · `POST /payroll/generate` · `PATCH /payroll/payslips/{id}` (bonus, advance) · `POST /payroll/finalize` · `POST /payroll/mark-paid` · `GET /payroll/payslips/{id}` |
| Self-service | `GET /me/workspace?month` · `POST /me/attendance/check-in` · `POST /me/attendance/check-out` · `POST /me/leaves` · `POST /me/leaves/{id}/cancel` |
| Holidays | `GET /holidays?from&to` · `POST /holidays` · `DELETE /holidays/{id}` |
| Timetable | `GET /timetable?classId&staffId` · `POST /timetable` · `PUT /timetable/{id}` · `DELETE /timetable/{id}` (409 on clash) |
| Class sessions | `GET /sessions?from&to&classId&staffId` (max 2 months) · `POST /sessions/overrides` {type CANCEL/RESCHEDULE/SUBSTITUTE/EXTRA} · `DELETE /sessions/overrides/{id}` · `GET/PUT /sessions/{key}/attendance` |
| Attendance corrections | `POST /me/attendance-requests` · `POST /me/attendance-requests/{id}/cancel` · `GET /attendance-requests?status` · `POST /attendance-requests/{id}/decision` |
| Public website | `GET /public/site` · `GET /public/offers/{code}?planId` · `POST /public/institutions/register` (now takes `planId`, `offerCode`; returns tokens so the owner is signed in) |
| Login | `POST /auth/login` with `institutionSlug` optional: without it the account is found by email + password; `409 {code: CHOOSE_INSTITUTION, institutions}` when the email is in several institutions |
| Website editor | `GET/PUT /platform/site` |
| Subscription billing | `GET /billing` · `POST /billing/quote` · `POST /billing/requests` · `POST /billing/requests/{id}/cancel` (allowed even when expired) · `GET /platform/billing?status` · `POST /platform/billing/{id}/approve` · `POST /platform/billing/{id}/reject` · `POST /platform/institutions/{id}/extend-trial` |
| Wardens | `GET /hostels/wardens` (any logged-in user of the institution) · wardens are saved inside `POST/PUT /hostels` as `wardens: [{staffId?, name, phone, role, duty, isPrimary}]` |
| Tests & marks | `GET /assessments?classId&subjectId&from&to` · `POST /assessments` · `PUT /assessments/{id}` · `DELETE /assessments/{id}` · `GET/PUT /assessments/{id}/results` |
| Performance | `GET /students/{id}/performance` · `POST /students/{id}/ratings` (one per teacher per month, upsert) · `DELETE /students/{id}/ratings/{rid}` |
| Track sheet | `GET /attendance/track-sheet?type=STAFF|STUDENT&from&to&classId` (≤186 days, inside retention) |
| Student attendance | `GET/PUT /student-attendance` · `GET /student-attendance/summary?classId&month` · `GET /students/{id}/attendance` |
| Expenses | CRUD `/expenses` (delete needs a reason) · `GET /expenses/categories` · `GET /reports/income-expense?months` |
| Data export | `GET /institution/export` (owner) · `GET /platform/institutions/{id}/export` (app owner) |
| App owner | `GET /platform/dashboard` · `GET/POST /platform/institutions` · `GET/PUT /platform/institutions/{id}` · `PATCH .../status {status, reason}` · `PUT .../subscription` · `POST .../free-period {months, note}` · `POST .../subscription-payment` · `GET .../history` · `POST .../reset-owner-password` · CRUD `/platform/plans` · `GET/PUT /platform/settings` |

**Module and subscription enforcement (backend must do this on every request):** map each endpoint to its module (see `moduleFor()` in `src/mock/server.ts`).
- Return **403** if the module is not in the institution's plan.
- Return **402** for writes when the plan has expired (reads still work).
- Return **403** for everything when the institution is deactivated.
- Remove permissions of disabled modules from `GET /auth/me`.

Permission codes are listed in `src/lib/permissions.ts` (`PAYMENT_RECORD`, `HOSTEL_ALLOCATE`, ...). `GET /auth/me` must return them in `user.permissions`.

**Spring Boot settings the frontend expects:**
- CORS: allow your frontend origin, `allowCredentials=true`, and allow the headers `Authorization`, `X-XSRF-TOKEN`, `Idempotency-Key`, `Content-Type`.
- Refresh cookie: `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. Rotate it on every refresh and revoke it on logout.
- If the frontend and API are on different sites, use `SameSite=None; Secure` for the cookie, and keep CSRF protection on the refresh/logout endpoints.

---

### Attendance data retention (backend)
`settings.attendanceRetentionMonths` (6 / 12 / 24 / 36, default 6). Run a nightly Spring `@Scheduled` job that deletes rows older than the cutoff from `staff_attendance`, `student_attendance`, `session_attendance` and `session_log` for each institution. Keep payslips and audit logs. Reject writes and reads older than the cutoff with 400, as the mock server does. Suggested indexes: `(institution_id, date)` on each attendance table and `(institution_id, day_of_week)` on `timetable_slot`.

## 6. Deployment

**Vercel (free):** import the repo, framework Vite, build `npm run build`, output `dist`. Set `VITE_API_BASE_URL` and `VITE_USE_MOCK=false` in Project Settings → Environment Variables. `vercel.json` already contains the SPA rewrites and security headers.

**Netlify / Cloudflare Pages:** build `npm run build`, publish `dist`. `public/_redirects` and `public/_headers` are included.

**Docker (any VM):**
```bash
docker build --build-arg VITE_API_BASE_URL=https://api.yourdomain.com/api/v1 -t tuitionhub-web .
docker run -p 8080:8080 tuitionhub-web
```
This runs non-root nginx with security headers, gzip and long-term caching of hashed assets.

**Production checklist:**
- `VITE_USE_MOCK=false`
- Real API URL in the env vars and in the CSP `connect-src`
- HTTPS only
- Backend CORS and cookie settings as above
- Run `npm audit` before each release
