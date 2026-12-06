-- =====================================================================================
-- TuitionHub - PART 2 DATABASE SCRIPT: all institution modules with full history
-- (= Flyway migration V4__institution_modules.sql)
--
-- Run AFTER tuitionhub_complete.sql (V1-V3). Safe to run more than once: every statement
-- uses "if not exists" / "drop ... if exists", so when the API starts later and Flyway applies
-- V4 again, nothing breaks.
--
-- Modules: academic (years, classes, sections, subjects), students + guardians + documents,
-- staff + assignments + salary, staff attendance, leave, attendance corrections, holidays,
-- timetable + class sessions, student attendance (daily and per period), fees (heads,
-- structures, charges, discounts), payments + receipts, tests + marks + ratings, hostels
-- (rooms, beds, wardens, allocations), payroll (payslips, salary advances), expenses,
-- messages sent to parents/staff, number series (receipt / admission / employee numbers).
--
-- History kept:
--   * row_history: every UPDATE and DELETE on the important tables is copied automatically
--     (old values, new values, who, when) by a database trigger - nothing is lost.
--   * student_history, staff_history, staff_salary_history: readable timelines
--     (admission, class change, promotion, left, rejoined, designation, salary revision...).
--   * Money is never deleted: payments are VOIDed, charges CANCELLED; the app login cannot
--     delete payments, charges, payslips or history rows.
--   * Every table carries institution_id with row-level security, and links between tables
--     always include institution_id, so a row can never point at another institution's data.
-- =====================================================================================

set search_path = tuitionhub, public;
set client_min_messages = warning;   -- hide "already exists, skipping" notes when run again

-- ---------------------------------------------------------------- who is making the change
-- The API sets app.user_id / app.user_name per transaction (like app.institution_id).
create or replace function tuitionhub.current_user_id() returns uuid
  language sql stable as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create or replace function tuitionhub.current_user_name() returns text
  language sql stable as $$ select coalesce(nullif(current_setting('app.user_name', true), ''), 'System') $$;

-- ---------------------------------------------------------------- automatic change history
create table if not exists row_history (
  id             bigserial primary key,
  institution_id uuid,
  table_name     text not null,
  row_id         text not null,
  operation      text not null check (operation in ('UPDATE','DELETE')),
  old_data       jsonb not null,
  new_data       jsonb,
  changed_fields text[],
  changed_by     uuid,
  changed_by_name text,
  changed_at     timestamptz not null default now()
);
create index if not exists row_history_row on row_history (table_name, row_id, changed_at desc);
create index if not exists row_history_inst on row_history (institution_id, changed_at desc);

create or replace function tuitionhub.track_changes() returns trigger
  language plpgsql as $$
declare
  -- password hashes are never copied into history
  o jsonb := to_jsonb(old) - 'password_hash';
  n jsonb := case when tg_op = 'UPDATE' then to_jsonb(new) - 'password_hash' else null end;
  diff text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into diff from jsonb_object_keys(n) k
     where k not in ('updated_at', 'last_login_at', 'failed_logins', 'locked_until', 'token_version')
       and (o -> k) is distinct from (n -> k);
    if to_jsonb(old) ->> 'password_hash' is distinct from to_jsonb(new) ->> 'password_hash' then
      diff := array_append(coalesce(diff, '{}'::text[]), 'password_changed');
    end if;
    if diff is null then return new; end if;   -- only login counters changed: not worth a history row
  end if;
  insert into tuitionhub.row_history (institution_id, table_name, row_id, operation, old_data, new_data, changed_fields, changed_by, changed_by_name)
  values ((o ->> 'institution_id')::uuid, tg_table_name, o ->> 'id', tg_op, o, n, diff, tuitionhub.current_user_id(), tuitionhub.current_user_name());
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function tuitionhub.touch_updated_at() returns trigger
  language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------- number series (receipts, admissions, employee codes, payslips)
create table if not exists number_series (
  institution_id uuid not null references institutions(id) on delete cascade,
  key            text not null,            -- RECEIPT, ADMISSION, EMPLOYEE, ...
  prefix         text not null default '',
  last_value     bigint not null default 0,
  primary key (institution_id, key)
);
-- Next number, safe when two people save at the same moment.
create or replace function tuitionhub.next_number(p_institution uuid, p_key text) returns bigint
  language sql as $$
  insert into tuitionhub.number_series (institution_id, key, last_value) values (p_institution, p_key, 1)
  on conflict (institution_id, key) do update set last_value = number_series.last_value + 1
  returning last_value $$;

-- =====================================================================================
-- ACADEMIC
-- =====================================================================================
create table if not exists academic_years (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name           text not null check (length(name) between 2 and 20),     -- 2026-27
  start_date     date not null,
  end_date       date not null,
  is_current     boolean not null default false,
  created_at     timestamptz not null default now(),
  check (end_date > start_date),
  unique (institution_id, id),
  unique (institution_id, name)
);
create unique index if not exists academic_years_one_current on academic_years (institution_id) where is_current;

create table if not exists classes (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name           text not null check (length(name) between 1 and 60),
  display_order  int not null default 0,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  unique (institution_id, id)
);
create unique index if not exists classes_name on classes (institution_id, lower(name)) where active;

create table if not exists sections (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  class_id       uuid not null,
  name           text not null check (length(name) between 1 and 30),
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (class_id, name),
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade
);

create table if not exists subjects (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  class_id       uuid not null,
  name           text not null check (length(name) between 1 and 60),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade
);

create table if not exists holidays (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  date           date not null,
  name           text not null,
  type           text not null default 'HOLIDAY' check (type in ('HOLIDAY','EVENT')),
  created_by     text,
  created_at     timestamptz not null default now(),
  unique (institution_id, date, name)
);

-- =====================================================================================
-- STUDENTS
-- =====================================================================================
create table if not exists students (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  admission_no   text not null,
  first_name     text not null check (length(first_name) between 1 and 60),
  last_name      text not null default '',
  dob            date,
  gender         text not null check (gender in ('MALE','FEMALE','OTHER')),
  phone          text,
  email          text,
  address        text,
  school_name    text,
  photo_url      text,
  join_date      date not null default current_date,
  status         text not null default 'ACTIVE' check (status in ('ACTIVE','INACTIVE','LEFT','PASSED_OUT')),
  left_on        date,
  left_reason    text,
  academic_year_id uuid,
  class_id       uuid not null,
  section_id     uuid,
  roll_no        text,
  notes          text,
  created_by     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (institution_id, admission_no),
  foreign key (institution_id, class_id) references classes (institution_id, id),
  foreign key (institution_id, section_id) references sections (institution_id, id),
  foreign key (institution_id, academic_year_id) references academic_years (institution_id, id)
);
create index if not exists students_class on students (institution_id, class_id, section_id) where status = 'ACTIVE';
create index if not exists students_name on students (institution_id, lower(first_name || ' ' || last_name));

create table if not exists guardians (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id     uuid not null,
  relation       text not null,
  name           text not null,
  phone          text not null,
  email          text,
  occupation     text,
  is_primary     boolean not null default false,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);
create index if not exists guardians_student on guardians (student_id);
create index if not exists guardians_phone on guardians (institution_id, phone);

create table if not exists student_documents (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id     uuid not null,
  doc_type       text not null,              -- BIRTH_CERTIFICATE, AADHAAR, TC, MARKSHEET, PHOTO, OTHER
  file_name      text not null,
  storage_path   text not null,              -- path in Supabase Storage / S3 (never a public URL)
  size_bytes     int,
  uploaded_by    text,
  uploaded_at    timestamptz not null default now(),
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);

-- Readable timeline: admitted, class / section changed, promoted, status changed, left, rejoined.
create table if not exists student_history (
  id             bigserial primary key,
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id     uuid not null,
  event          text not null check (event in ('ADMITTED','CLASS_CHANGED','SECTION_CHANGED','PROMOTED','STATUS_CHANGED','LEFT','REJOINED','PASSED_OUT','DETAILS_CHANGED')),
  from_class_id  uuid, to_class_id uuid,
  from_section_id uuid, to_section_id uuid,
  from_status    text, to_status text,
  academic_year_id uuid,
  note           text,
  at             timestamptz not null default now(),
  by_name        text not null default 'System',
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);
create index if not exists student_history_student on student_history (student_id, at desc);

-- Filled automatically, so the timeline is complete even if the app forgets.
create or replace function tuitionhub.student_timeline() returns trigger
  language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into tuitionhub.student_history (institution_id, student_id, event, to_class_id, to_section_id, to_status, academic_year_id, by_name)
    values (new.institution_id, new.id, 'ADMITTED', new.class_id, new.section_id, new.status, new.academic_year_id, tuitionhub.current_user_name());
    return new;
  end if;
  if new.class_id is distinct from old.class_id then
    insert into tuitionhub.student_history (institution_id, student_id, event, from_class_id, to_class_id, from_section_id, to_section_id, academic_year_id, by_name)
    values (new.institution_id, new.id, case when new.academic_year_id is distinct from old.academic_year_id then 'PROMOTED' else 'CLASS_CHANGED' end,
            old.class_id, new.class_id, old.section_id, new.section_id, new.academic_year_id, tuitionhub.current_user_name());
  elsif new.section_id is distinct from old.section_id then
    insert into tuitionhub.student_history (institution_id, student_id, event, from_section_id, to_section_id, by_name)
    values (new.institution_id, new.id, 'SECTION_CHANGED', old.section_id, new.section_id, tuitionhub.current_user_name());
  end if;
  if new.status is distinct from old.status then
    insert into tuitionhub.student_history (institution_id, student_id, event, from_status, to_status, note, by_name)
    values (new.institution_id, new.id,
            case when new.status = 'LEFT' then 'LEFT' when new.status = 'PASSED_OUT' then 'PASSED_OUT'
                 when old.status in ('LEFT','INACTIVE','PASSED_OUT') and new.status = 'ACTIVE' then 'REJOINED' else 'STATUS_CHANGED' end,
            old.status, new.status, new.left_reason, tuitionhub.current_user_name());
  end if;
  return new;
end $$;

-- =====================================================================================
-- STAFF
-- =====================================================================================
create table if not exists staff (
  id                uuid primary key default gen_random_uuid(),
  institution_id    uuid not null references institutions(id) on delete cascade,
  user_id           uuid references app_users(id) on delete set null,     -- login, if given
  employee_code     text not null,
  name              text not null check (length(name) between 2 and 80),
  gender            text not null default 'OTHER' check (gender in ('MALE','FEMALE','OTHER')),
  phone             text not null,
  email             text,
  staff_type        text not null default 'TEACHING' check (staff_type in ('TEACHING','NON_TEACHING')),
  designation       text not null default '',
  qualification     text,
  joining_date      date,
  leaving_date      date,
  address           text,
  emergency_contact text,
  photo_url         text,
  status            text not null default 'ACTIVE' check (status in ('ACTIVE','INACTIVE','RESIGNED')),
  -- current shift (null = institution default)
  shift_start       time,
  shift_end         time,
  grace_minutes     int,
  -- current salary (every change is also kept in staff_salary_history)
  basic_salary      numeric(12,2) not null default 0 check (basic_salary >= 0),
  allowances        jsonb not null default '[]'::jsonb,     -- [{name, amount}]
  deductions        jsonb not null default '[]'::jsonb,
  bank_account_name text,
  bank_account_last4 text,                                   -- only last 4 digits; full number stays outside the app
  ifsc              text,
  upi_id            text,
  created_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (institution_id, id),
  unique (institution_id, employee_code)
);
create index if not exists staff_active on staff (institution_id) where status = 'ACTIVE';

create table if not exists staff_assignments (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  class_id       uuid not null,
  section_id     uuid,
  subject_id     uuid,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade,
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade,
  foreign key (institution_id, section_id) references sections (institution_id, id) on delete cascade,
  foreign key (institution_id, subject_id) references subjects (institution_id, id) on delete cascade
);

create table if not exists staff_salary_history (
  id             bigserial primary key,
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  effective_from date not null default current_date,
  basic_salary   numeric(12,2) not null,
  allowances     jsonb not null default '[]'::jsonb,
  deductions     jsonb not null default '[]'::jsonb,
  gross          numeric(12,2) not null,
  reason         text,
  changed_by     text not null default 'System',
  changed_at     timestamptz not null default now(),
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade
);
create index if not exists salary_history_staff on staff_salary_history (staff_id, effective_from desc);

create table if not exists staff_history (
  id             bigserial primary key,
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  event          text not null check (event in ('JOINED','DESIGNATION_CHANGED','TYPE_CHANGED','STATUS_CHANGED','RESIGNED','REJOINED','SHIFT_CHANGED','LOGIN_GIVEN','LOGIN_REMOVED')),
  from_value     text,
  to_value       text,
  note           text,
  at             timestamptz not null default now(),
  by_name        text not null default 'System',
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade
);
create index if not exists staff_history_staff on staff_history (staff_id, at desc);

create or replace function tuitionhub.staff_timeline() returns trigger
  language plpgsql as $$
declare gross_new numeric(12,2);
begin
  gross_new := new.basic_salary + coalesce((select sum((a ->> 'amount')::numeric) from jsonb_array_elements(new.allowances) a), 0);
  if tg_op = 'INSERT' then
    insert into tuitionhub.staff_history (institution_id, staff_id, event, to_value, by_name)
    values (new.institution_id, new.id, 'JOINED', new.designation, tuitionhub.current_user_name());
    insert into tuitionhub.staff_salary_history (institution_id, staff_id, effective_from, basic_salary, allowances, deductions, gross, reason, changed_by)
    values (new.institution_id, new.id, coalesce(new.joining_date, current_date), new.basic_salary, new.allowances, new.deductions, gross_new, 'Joining salary', tuitionhub.current_user_name());
    return new;
  end if;
  if new.designation is distinct from old.designation then
    insert into tuitionhub.staff_history (institution_id, staff_id, event, from_value, to_value, by_name)
    values (new.institution_id, new.id, 'DESIGNATION_CHANGED', old.designation, new.designation, tuitionhub.current_user_name());
  end if;
  if new.staff_type is distinct from old.staff_type then
    insert into tuitionhub.staff_history (institution_id, staff_id, event, from_value, to_value, by_name)
    values (new.institution_id, new.id, 'TYPE_CHANGED', old.staff_type, new.staff_type, tuitionhub.current_user_name());
  end if;
  if new.status is distinct from old.status then
    insert into tuitionhub.staff_history (institution_id, staff_id, event, from_value, to_value, by_name)
    values (new.institution_id, new.id, case when new.status = 'RESIGNED' then 'RESIGNED' when old.status = 'RESIGNED' then 'REJOINED' else 'STATUS_CHANGED' end,
            old.status, new.status, tuitionhub.current_user_name());
  end if;
  if (new.shift_start, new.shift_end, new.grace_minutes) is distinct from (old.shift_start, old.shift_end, old.grace_minutes) then
    insert into tuitionhub.staff_history (institution_id, staff_id, event, from_value, to_value, by_name)
    values (new.institution_id, new.id, 'SHIFT_CHANGED', concat_ws('-', old.shift_start, old.shift_end), concat_ws('-', new.shift_start, new.shift_end), tuitionhub.current_user_name());
  end if;
  if (new.basic_salary, new.allowances, new.deductions) is distinct from (old.basic_salary, old.allowances, old.deductions) then
    insert into tuitionhub.staff_salary_history (institution_id, staff_id, basic_salary, allowances, deductions, gross, reason, changed_by)
    values (new.institution_id, new.id, new.basic_salary, new.allowances, new.deductions, gross_new, 'Salary revised', tuitionhub.current_user_name());
  end if;
  if new.user_id is distinct from old.user_id then
    insert into tuitionhub.staff_history (institution_id, staff_id, event, by_name)
    values (new.institution_id, new.id, case when new.user_id is null then 'LOGIN_REMOVED' else 'LOGIN_GIVEN' end, tuitionhub.current_user_name());
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- staff attendance, leave, corrections
create table if not exists staff_attendance (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  date           date not null,
  status         text not null check (status in ('PRESENT','LATE','HALF_DAY','ABSENT','LEAVE','HOLIDAY')),
  check_in       time,
  check_out      time,
  late_minutes   int not null default 0,
  worked_minutes int,
  source         text not null default 'ADMIN' check (source in ('ADMIN','SELF','LEAVE','REQUEST','HOLIDAY')),
  note           text,
  marked_by      text,
  marked_at      timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (staff_id, date),
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade
);
create index if not exists staff_att_day on staff_attendance (institution_id, date);

create table if not exists leave_balances (
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  year           int not null,
  leave_type     text not null check (leave_type in ('CASUAL','SICK','EARNED','UNPAID')),
  allotted       numeric(5,1) not null default 0,
  used           numeric(5,1) not null default 0,
  primary key (staff_id, year, leave_type),
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade
);

create table if not exists leave_requests (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  leave_type     text not null check (leave_type in ('CASUAL','SICK','EARNED','UNPAID')),
  from_date      date not null,
  to_date        date not null,
  days           numeric(5,1) not null check (days > 0),
  reason         text not null,
  status         text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED','CANCELLED')),
  applied_at     timestamptz not null default now(),
  decided_by     text,
  decided_at     timestamptz,
  decision_note  text,
  check (to_date >= from_date),
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade
);
create index if not exists leave_staff on leave_requests (staff_id, from_date desc);
create index if not exists leave_pending on leave_requests (institution_id) where status = 'PENDING';

create table if not exists attendance_requests (
  id               uuid primary key default gen_random_uuid(),
  institution_id   uuid not null references institutions(id) on delete cascade,
  staff_id         uuid not null,
  date             date not null,
  requested_status text not null check (requested_status in ('PRESENT','LATE','HALF_DAY','ABSENT','LEAVE','HOLIDAY')),
  check_in         time,
  check_out        time,
  reason           text not null,
  status           text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED','CANCELLED')),
  applied_at       timestamptz not null default now(),
  decided_by       text,
  decided_at       timestamptz,
  decision_note    text,
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete cascade
);
create index if not exists att_req_pending on attendance_requests (institution_id) where status = 'PENDING';

-- =====================================================================================
-- TIMETABLE, CLASS SESSIONS, STUDENT ATTENDANCE
-- =====================================================================================
create table if not exists timetable_slots (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  class_id       uuid not null,
  section_id     uuid,
  subject_id     uuid,
  staff_id       uuid,
  day_of_week    int not null check (day_of_week between 0 and 6),    -- 0 = Sunday
  start_time     time not null,
  end_time       time not null,
  room           text,
  effective_from date,
  effective_to   date,
  created_at     timestamptz not null default now(),
  check (end_time > start_time),
  unique (institution_id, id),
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade,
  foreign key (institution_id, section_id) references sections (institution_id, id) on delete cascade,
  foreign key (institution_id, subject_id) references subjects (institution_id, id) on delete set null (subject_id),
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete set null (staff_id)
);
create index if not exists timetable_day on timetable_slots (institution_id, day_of_week);

-- One-off changes: cancel a class, extra class, reschedule, substitute teacher.
create table if not exists session_overrides (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  type           text not null check (type in ('CANCEL','EXTRA','RESCHEDULE','SUBSTITUTE')),
  date           date not null,
  slot_id        uuid,
  class_id       uuid not null,
  section_id     uuid,
  subject_id     uuid,
  staff_id       uuid,
  start_time     time,
  end_time       time,
  room           text,
  note           text,
  created_by     text,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, slot_id) references timetable_slots (institution_id, id) on delete cascade,
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade
);
create index if not exists overrides_date on session_overrides (institution_id, date);

-- A class that actually took place (teacher started it / took attendance).
create table if not exists class_sessions (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  session_key    text not null,             -- slotId|date or overrideId
  date           date not null,
  slot_id        uuid,
  override_id    uuid,
  class_id       uuid not null,
  section_id     uuid,
  subject_id     uuid,
  staff_id       uuid,
  started_at     time,
  late_minutes   int not null default 0,
  present        int not null default 0,
  total          int not null default 0,
  conducted_by   text,
  saved_at       timestamptz not null default now(),
  unique (institution_id, session_key),
  unique (institution_id, id),
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade
);
create index if not exists sessions_date on class_sessions (institution_id, date);

-- Daily attendance (one mark per student per day).
create table if not exists student_attendance (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id     uuid not null,
  date           date not null,
  status         text not null check (status in ('PRESENT','ABSENT','LATE','LEAVE')),
  class_id       uuid not null,              -- class at the time, so old reports stay right after promotion
  section_id     uuid,
  note           text,
  marked_by      text,
  marked_at      timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (student_id, date),
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);
create index if not exists student_att_class_day on student_attendance (institution_id, class_id, date);
create index if not exists student_att_day on student_attendance (institution_id, date);

-- Period-wise attendance inside a class session.
create table if not exists session_attendance (
  institution_id uuid not null references institutions(id) on delete cascade,
  session_id     uuid not null,
  student_id     uuid not null,
  status         text not null check (status in ('PRESENT','ABSENT','LATE','LEAVE')),
  marked_at      timestamptz not null default now(),
  primary key (session_id, student_id),
  foreign key (institution_id, session_id) references class_sessions (institution_id, id) on delete cascade,
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);

-- =====================================================================================
-- FEES & PAYMENTS
-- =====================================================================================
create table if not exists fee_heads (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name           text not null,
  frequency      text not null check (frequency in ('MONTHLY','QUARTERLY','HALF_YEARLY','YEARLY','ONE_TIME','AD_HOC')),
  active         boolean not null default true,
  is_system      boolean not null default false,   -- e.g. Hostel Rent, Late Fee
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (institution_id, name)
);

create table if not exists fee_structures (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name           text not null,
  class_id       uuid not null,
  academic_year_id uuid not null,
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade,
  foreign key (institution_id, academic_year_id) references academic_years (institution_id, id) on delete cascade
);

create table if not exists fee_structure_items (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  structure_id   uuid not null,
  fee_head_id    uuid not null,
  amount         numeric(12,2) not null check (amount >= 0),
  frequency      text not null check (frequency in ('MONTHLY','QUARTERLY','HALF_YEARLY','YEARLY','ONE_TIME','AD_HOC')),
  due_day        int not null default 10 check (due_day between 1 and 28),
  foreign key (institution_id, structure_id) references fee_structures (institution_id, id) on delete cascade,
  foreign key (institution_id, fee_head_id) references fee_heads (institution_id, id)
);

-- Every amount a student owes. Never deleted: wrong charges are CANCELLED with a reason.
create table if not exists fee_charges (
  id              uuid primary key default gen_random_uuid(),
  institution_id  uuid not null references institutions(id) on delete cascade,
  student_id      uuid not null,
  fee_head_id     uuid not null,
  fee_head_name   text not null,
  period_label    text,                       -- "Jun 2026", "Q1 2026-27"
  period_key      text,                       -- used to stop the same monthly fee being charged twice
  description     text not null,
  amount          numeric(12,2) not null check (amount >= 0),
  discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  paid_amount     numeric(12,2) not null default 0 check (paid_amount >= 0),
  due_date        date not null,
  source          text not null default 'STRUCTURE' check (source in ('STRUCTURE','ADHOC','LATE_FEE','HOSTEL')),
  status          text not null default 'OPEN' check (status in ('OPEN','PARTIAL','PAID','CANCELLED')),
  hostel_allocation_id uuid,
  cancel_reason   text,
  cancelled_by    text,
  cancelled_at    timestamptz,
  created_by      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (discount_amount + paid_amount <= amount),
  unique (institution_id, id),
  foreign key (institution_id, student_id) references students (institution_id, id),
  foreign key (institution_id, fee_head_id) references fee_heads (institution_id, id)
);
create unique index if not exists charges_no_duplicate on fee_charges (student_id, fee_head_id, period_key) where period_key is not null and status <> 'CANCELLED';
create index if not exists charges_student on fee_charges (student_id, due_date);
create index if not exists charges_open on fee_charges (institution_id, due_date) where status in ('OPEN','PARTIAL');

-- Discounts / waivers given on a charge (who, how much, why).
create table if not exists fee_adjustments (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  charge_id      uuid not null,
  type           text not null check (type in ('DISCOUNT','WAIVER','SCHOLARSHIP','CORRECTION')),
  amount         numeric(12,2) not null check (amount > 0),
  reason         text not null,
  created_by     text not null,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, charge_id) references fee_charges (institution_id, id)
);

-- Money received. Never deleted: a wrong payment is VOIDed with a reason.
create table if not exists payments (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  receipt_no     text not null,
  student_id     uuid not null,
  amount         numeric(12,2) not null check (amount > 0),
  advance_amount numeric(12,2) not null default 0 check (advance_amount >= 0),   -- part not used against any charge
  mode           text not null check (mode in ('CASH','UPI','BANK_TRANSFER','CHEQUE','CARD','ONLINE')),
  reference_no   text,
  payer_name     text,
  paid_on        date not null,
  remarks        text,
  status         text not null default 'ACTIVE' check (status in ('ACTIVE','VOID')),
  void_reason    text,
  voided_by      text,
  voided_at      timestamptz,
  collected_by   text not null,
  collected_by_id uuid,
  idempotency_key text,                       -- stops a double click from saving the same payment twice
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (institution_id, receipt_no),
  foreign key (institution_id, student_id) references students (institution_id, id)
);
create unique index if not exists payments_idem on payments (institution_id, idempotency_key) where idempotency_key is not null;
create index if not exists payments_student on payments (student_id, paid_on desc);
create index if not exists payments_day on payments (institution_id, paid_on) where status = 'ACTIVE';

create table if not exists payment_allocations (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  payment_id     uuid not null,
  charge_id      uuid not null,
  amount         numeric(12,2) not null check (amount > 0),
  foreign key (institution_id, payment_id) references payments (institution_id, id),
  foreign key (institution_id, charge_id) references fee_charges (institution_id, id)
);
create index if not exists alloc_payment on payment_allocations (payment_id);
create index if not exists alloc_charge on payment_allocations (charge_id);

-- Link for parents to view a fee statement without logging in (token stored as a hash).
create table if not exists statement_links (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id     uuid not null,
  token_hash     text not null unique,
  expires_at     timestamptz not null,
  created_by     text,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);

-- =====================================================================================
-- TESTS, MARKS, RATINGS
-- =====================================================================================
create table if not exists assessments (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name           text not null,
  type           text not null check (type in ('UNIT_TEST','WEEKLY_TEST','MONTHLY_TEST','MID_TERM','FINAL','MOCK','ASSIGNMENT','OTHER')),
  class_id       uuid not null,
  section_id     uuid,
  subject_id     uuid,
  academic_year_id uuid,
  date           date not null,
  max_marks      numeric(6,2) not null check (max_marks > 0),
  pass_marks     numeric(6,2) not null default 0,
  description    text,
  created_by     text,
  created_at     timestamptz not null default now(),
  check (pass_marks <= max_marks),
  unique (institution_id, id),
  foreign key (institution_id, class_id) references classes (institution_id, id) on delete cascade,
  foreign key (institution_id, subject_id) references subjects (institution_id, id) on delete set null (subject_id)
);
create index if not exists assessments_class on assessments (institution_id, class_id, date desc);

create table if not exists assessment_results (
  institution_id uuid not null references institutions(id) on delete cascade,
  assessment_id  uuid not null,
  student_id     uuid not null,
  marks          numeric(6,2),
  absent         boolean not null default false,
  remark         text,
  entered_by     text,
  entered_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (assessment_id, student_id),
  check (absent or marks is not null),
  foreign key (institution_id, assessment_id) references assessments (institution_id, id) on delete cascade,
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);
create index if not exists results_student on assessment_results (student_id);

create table if not exists student_ratings (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  student_id     uuid not null,
  period         text not null,               -- 2026-06
  understanding  int check (understanding between 1 and 5),
  homework       int check (homework between 1 and 5),
  participation  int check (participation between 1 and 5),
  discipline     int check (discipline between 1 and 5),
  behaviour      int check (behaviour between 1 and 5),
  overall        numeric(3,1) not null,
  comment        text,
  rated_by       text not null,
  rated_by_id    uuid,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, student_id) references students (institution_id, id) on delete cascade
);
create index if not exists ratings_student on student_ratings (student_id, period desc);

-- =====================================================================================
-- HOSTEL
-- =====================================================================================
create table if not exists hostels (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  name           text not null,
  type           text not null check (type in ('BOYS','GIRLS','COED')),
  address        text,
  floors         int not null default 1 check (floors between 1 and 50),
  default_rent   numeric(12,2) not null default 0,
  deposit_amount numeric(12,2) not null default 0,
  status         text not null default 'ACTIVE' check (status in ('ACTIVE','INACTIVE')),
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (institution_id, name)
);

create table if not exists hostel_wardens (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  hostel_id      uuid not null,
  staff_id       uuid,
  name           text not null,
  phone          text not null,
  role           text not null default 'WARDEN' check (role in ('WARDEN','ASSISTANT','NIGHT','SECURITY')),
  duty           text,
  gender         text check (gender in ('MALE','FEMALE','OTHER')),
  is_primary     boolean not null default false,
  created_at     timestamptz not null default now(),
  foreign key (institution_id, hostel_id) references hostels (institution_id, id) on delete cascade,
  foreign key (institution_id, staff_id) references staff (institution_id, id) on delete set null (staff_id)
);

create table if not exists hostel_rooms (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  hostel_id      uuid not null,
  floor_no       int not null default 0,
  room_no        text not null,
  room_type      text not null check (room_type in ('SINGLE','DOUBLE','TRIPLE','DORMITORY')),
  capacity       int not null check (capacity between 1 and 50),
  amenities      text[] not null default '{}',
  monthly_rent   numeric(12,2) not null default 0,
  status         text not null default 'ACTIVE' check (status in ('ACTIVE','MAINTENANCE','INACTIVE')),
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (hostel_id, room_no),
  foreign key (institution_id, hostel_id) references hostels (institution_id, id) on delete cascade
);

create table if not exists hostel_beds (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  room_id        uuid not null,
  label          text not null,
  status         text not null default 'AVAILABLE' check (status in ('AVAILABLE','BLOCKED')),
  rent_override  numeric(12,2),
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  unique (room_id, label),
  foreign key (institution_id, room_id) references hostel_rooms (institution_id, id) on delete cascade
);

-- Who stayed in which bed, from when to when. Ended / transferred stays are kept as history.
create table if not exists hostel_allocations (
  id               uuid primary key default gen_random_uuid(),
  institution_id   uuid not null references institutions(id) on delete cascade,
  student_id       uuid not null,
  hostel_id        uuid not null,
  room_id          uuid not null,
  bed_id           uuid not null,
  start_date       date not null,
  planned_end_date date,
  actual_end_date  date,
  monthly_rent     numeric(12,2) not null default 0,
  deposit          numeric(12,2) not null default 0,
  deposit_refunded numeric(12,2) not null default 0,
  status           text not null default 'ACTIVE' check (status in ('ACTIVE','ENDED','TRANSFERRED','CANCELLED')),
  previous_allocation_id uuid,
  remarks          text,
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (institution_id, id),
  foreign key (institution_id, student_id) references students (institution_id, id),
  foreign key (institution_id, hostel_id) references hostels (institution_id, id),
  foreign key (institution_id, room_id) references hostel_rooms (institution_id, id),
  foreign key (institution_id, bed_id) references hostel_beds (institution_id, id)
);
-- One student in one bed at a time, and one active stay per student.
create unique index if not exists alloc_one_per_bed on hostel_allocations (bed_id) where status = 'ACTIVE';
create unique index if not exists alloc_one_per_student on hostel_allocations (student_id) where status = 'ACTIVE';

-- =====================================================================================
-- PAYROLL
-- =====================================================================================
create table if not exists salary_advances (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  staff_id       uuid not null,
  amount         numeric(12,2) not null check (amount > 0),
  given_on       date not null,
  monthly_recovery numeric(12,2) not null default 0,
  recovered      numeric(12,2) not null default 0,
  status         text not null default 'OPEN' check (status in ('OPEN','CLOSED','CANCELLED')),
  note           text,
  created_by     text,
  created_at     timestamptz not null default now(),
  unique (institution_id, id),
  foreign key (institution_id, staff_id) references staff (institution_id, id)
);

-- Salary slip per staff per month. Kept forever; a FINALIZED / PAID slip is never recalculated.
create table if not exists payslips (
  id               uuid primary key default gen_random_uuid(),
  institution_id   uuid not null references institutions(id) on delete cascade,
  staff_id         uuid not null,
  month            text not null check (month ~ '^\d{4}-\d{2}$'),     -- 2026-06
  employee_code    text not null,
  staff_name       text not null,
  designation      text not null default '',
  working_days     numeric(5,1) not null,
  payable_days     numeric(5,1) not null,
  present_days     numeric(5,1) not null default 0,
  leave_days       numeric(5,1) not null default 0,
  absent_days      numeric(5,1) not null default 0,
  half_days        numeric(5,1) not null default 0,
  late_days        int not null default 0,
  late_deduction_days numeric(5,1) not null default 0,
  basic            numeric(12,2) not null,
  allowances       jsonb not null default '[]'::jsonb,
  deductions       jsonb not null default '[]'::jsonb,
  gross            numeric(12,2) not null,
  lop_amount       numeric(12,2) not null default 0,
  bonus            numeric(12,2) not null default 0,
  advance_deduction numeric(12,2) not null default 0,
  total_deductions numeric(12,2) not null default 0,
  net              numeric(12,2) not null,
  status           text not null default 'DRAFT' check (status in ('DRAFT','FINALIZED','PAID')),
  paid_on          date,
  payment_mode     text check (payment_mode in ('CASH','UPI','BANK_TRANSFER','CHEQUE','CARD','ONLINE')),
  payment_reference text,
  paid_by          text,
  remarks          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (institution_id, id),
  unique (staff_id, month),
  foreign key (institution_id, staff_id) references staff (institution_id, id)
);
create index if not exists payslips_month on payslips (institution_id, month);

-- =====================================================================================
-- EXPENSES
-- =====================================================================================
create table if not exists expenses (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  date           date not null,
  category       text not null,                -- Rent, Electricity, Salary, Stationery, ...
  description    text not null,
  amount         numeric(12,2) not null check (amount > 0),
  paid_to        text,
  mode           text not null check (mode in ('CASH','UPI','BANK_TRANSFER','CHEQUE','CARD','ONLINE')),
  reference      text,
  source         text not null default 'MANUAL' check (source in ('MANUAL','PAYROLL')),
  payslip_id     uuid,
  receipt_path   text,                          -- bill photo in storage
  created_by     text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (institution_id, payslip_id) references payslips (institution_id, id)
);
create index if not exists expenses_day on expenses (institution_id, date desc);

-- =====================================================================================
-- MESSAGES (WhatsApp / SMS / call log to parents and staff)
-- =====================================================================================
create table if not exists communication_log (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  channel        text not null check (channel in ('WHATSAPP','SMS','CALL','EMAIL')),
  purpose        text not null,                -- FEE_REMINDER, ABSENT_ALERT, TEST_RESULT, GENERAL ...
  student_id     uuid,
  staff_id       uuid,
  to_name        text,
  to_phone       text,
  message        text,
  status         text not null default 'OPENED' check (status in ('OPENED','SENT','FAILED')),
  sent_by        text not null,
  sent_at        timestamptz not null default now()
);
create index if not exists comm_student on communication_log (student_id, sent_at desc);
create index if not exists comm_inst on communication_log (institution_id, sent_at desc);

-- =====================================================================================
-- TRIGGERS: updated_at, timelines, automatic change history
-- =====================================================================================
do $$
declare t text;
begin
  -- updated_at
  foreach t in array array['students','staff','staff_attendance','student_attendance','fee_charges','assessment_results','hostel_allocations','payslips','expenses'] loop
    execute format('drop trigger if exists touch_updated_at on tuitionhub.%I', t);
    execute format('create trigger touch_updated_at before update on tuitionhub.%I for each row execute function tuitionhub.touch_updated_at()', t);
  end loop;
  -- full change history (old + new values, who, when)
  foreach t in array array['institutions','app_users','students','guardians','staff','staff_assignments','staff_attendance','leave_requests','attendance_requests',
                           'student_attendance','timetable_slots','fee_heads','fee_structures','fee_structure_items','fee_charges','payments','payment_allocations',
                           'assessments','assessment_results','student_ratings','hostels','hostel_wardens','hostel_rooms','hostel_beds','hostel_allocations',
                           'salary_advances','payslips','expenses','classes','sections','subjects','academic_years','holidays'] loop
    execute format('drop trigger if exists track_changes on tuitionhub.%I', t);
    execute format('create trigger track_changes after update or delete on tuitionhub.%I for each row execute function tuitionhub.track_changes()', t);
  end loop;
end $$;

drop trigger if exists student_timeline on students;
create trigger student_timeline after insert or update on students for each row execute function tuitionhub.student_timeline();
drop trigger if exists staff_timeline on staff;
create trigger staff_timeline after insert or update on staff for each row execute function tuitionhub.staff_timeline();

-- =====================================================================================
-- ROW-LEVEL SECURITY: every institution sees only its own rows
-- =====================================================================================
do $$
declare t text;
begin
  foreach t in array array['number_series','academic_years','classes','sections','subjects','holidays','students','guardians','student_documents','student_history',
                           'staff','staff_assignments','staff_salary_history','staff_history','staff_attendance','leave_balances','leave_requests','attendance_requests',
                           'timetable_slots','session_overrides','class_sessions','student_attendance','session_attendance',
                           'fee_heads','fee_structures','fee_structure_items','fee_charges','fee_adjustments','payments','payment_allocations','statement_links',
                           'assessments','assessment_results','student_ratings',
                           'hostels','hostel_wardens','hostel_rooms','hostel_beds','hostel_allocations',
                           'salary_advances','payslips','expenses','communication_log'] loop
    execute format('alter table tuitionhub.%I enable row level security', t);
    execute format('alter table tuitionhub.%I force row level security', t);
    execute format('drop policy if exists tenant_rows on tuitionhub.%I', t);
    execute format('create policy tenant_rows on tuitionhub.%I using (tuitionhub.is_platform() or institution_id = tuitionhub.current_institution()) '
                   'with check (tuitionhub.is_platform() or institution_id = tuitionhub.current_institution())', t);
  end loop;
end $$;

-- History rows: institutions read their own; only triggers write them.
alter table row_history enable row level security;
alter table row_history force row level security;
drop policy if exists tenant_rows on row_history;
create policy tenant_rows on row_history using (tuitionhub.is_platform() or institution_id = tuitionhub.current_institution())
  with check (tuitionhub.is_platform() or institution_id is not distinct from tuitionhub.current_institution());

-- =====================================================================================
-- PERMISSIONS for the API login (tuitionhub_app)
-- =====================================================================================
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'tuitionhub_app') then
    execute 'grant usage on schema tuitionhub to tuitionhub_app';
    execute 'grant select, insert, update, delete on all tables in schema tuitionhub to tuitionhub_app';
    execute 'grant usage, select on all sequences in schema tuitionhub to tuitionhub_app';
    execute 'grant execute on all functions in schema tuitionhub to tuitionhub_app';
    -- money and history are never deleted by the app (void / cancel instead)
    execute 'revoke delete on tuitionhub.payments, tuitionhub.payment_allocations, tuitionhub.fee_charges, tuitionhub.fee_adjustments, '
            'tuitionhub.payslips, tuitionhub.salary_advances, tuitionhub.student_history, tuitionhub.staff_history, '
            'tuitionhub.staff_salary_history, tuitionhub.communication_log from tuitionhub_app';
    execute 'revoke update, delete on tuitionhub.row_history, tuitionhub.student_history, tuitionhub.staff_history, '
            'tuitionhub.staff_salary_history, tuitionhub.fee_adjustments from tuitionhub_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema tuitionhub from anon, authenticated';
  end if;
end $$;
