-- =====================================================================================
-- TuitionHub - PART 3 DATABASE SCRIPT: client data privacy and encryption
-- (= Flyway migration V5__client_data_privacy.sql)
--
-- Run AFTER tuitionhub_complete.sql and tuitionhub_part2_modules.sql. Safe to run more than once.
--
-- What it does
--  1. Each institution gets its own encryption key (table institution_keys). The key is stored only
--     in wrapped (encrypted) form; the master key that unwraps it is NOT in the database.
--  2. Personal and payment details are stored encrypted by the API (AES-256-GCM): names, phones,
--     emails, addresses, guardian details, payer names, UPI / cheque / bank references, remarks,
--     reasons and notes. In the database (Supabase dashboard, SQL editor, backups) they look like
--     "e1.1.fdKT//fKSDLjtH7u..." - unreadable without the institution's key.
--     Columns are marked with the comment "ENCRYPTED" so anyone looking at the schema knows.
--  3. Search on encrypted values uses "blind index" columns (*_bidx): a keyed fingerprint that lets
--     the app find "the student with phone 98765 43210" without the phone being readable.
--  4. The company (app owner) console can no longer read client tables at all: the "platform"
--     bypass is removed from every client table's row-level-security rule. The owner sees only
--     counts, through tuitionhub.institution_usage().
--  Amounts and dates stay as numbers so dues, receipts and reports are always calculated correctly
--  by the database; without the encrypted names they cannot be linked to a person.
-- =====================================================================================

set search_path = tuitionhub, public;
set client_min_messages = warning;

-- ---------------------------------------------------------------- 1. per-institution keys
create table if not exists institution_keys (
  institution_id uuid not null references institutions(id) on delete cascade,
  version        int not null default 1,
  wrapped_key    text not null,               -- data key encrypted with the master key (AES-256-GCM)
  master_key_id  text not null,               -- fingerprint of the master key used (not secret)
  created_at     timestamptz not null default now(),
  retired_at     timestamptz,
  primary key (institution_id, version)
);
alter table institution_keys enable row level security;
alter table institution_keys force row level security;
drop policy if exists tenant_rows on institution_keys;
-- Only the institution's own request context can read or create its key. The company console cannot.
create policy tenant_rows on institution_keys using (institution_id = current_institution()) with check (institution_id = current_institution());

-- ---------------------------------------------------------------- 2. encrypted columns: remove checks that would reject ciphertext
alter table students drop constraint if exists students_first_name_check;
alter table staff    drop constraint if exists staff_name_check;
drop index if exists students_name;      -- name search now happens after decryption, inside the institution's session
drop index if exists guardians_phone;    -- replaced by phone_bidx

-- dob is a date column; an encrypted date of birth needs text
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'tuitionhub' and table_name = 'students' and column_name = 'dob' and data_type = 'date') then
    alter table tuitionhub.students alter column dob type text using dob::text;
  end if;
end $$;

-- ---------------------------------------------------------------- 3. blind-index columns for exact search
alter table students  add column if not exists phone_bidx text;
alter table students  add column if not exists name_bidx  text;
alter table guardians add column if not exists phone_bidx text;
alter table staff     add column if not exists phone_bidx text;
alter table staff     add column if not exists email_bidx text;
alter table payments  add column if not exists reference_bidx text;   -- catch the same UTR entered twice
create index if not exists students_phone_bidx  on students  (institution_id, phone_bidx)  where phone_bidx is not null;
create index if not exists students_name_bidx   on students  (institution_id, name_bidx)   where name_bidx is not null;
create index if not exists guardians_phone_bidx on guardians (institution_id, phone_bidx)  where phone_bidx is not null;
create index if not exists staff_phone_bidx     on staff     (institution_id, phone_bidx)  where phone_bidx is not null;
create index if not exists payments_ref_bidx    on payments  (institution_id, reference_bidx) where reference_bidx is not null and status = 'ACTIVE';

-- ---------------------------------------------------------------- mark every encrypted column
do $$
declare
  c text[];
  cols text[][] := array[
    array['students','first_name'], array['students','last_name'], array['students','dob'], array['students','phone'], array['students','email'],
    array['students','address'], array['students','school_name'], array['students','photo_url'], array['students','left_reason'], array['students','notes'],
    array['guardians','name'], array['guardians','phone'], array['guardians','email'], array['guardians','occupation'],
    array['student_documents','file_name'],
    array['student_history','note'],
    array['staff','name'], array['staff','phone'], array['staff','email'], array['staff','qualification'], array['staff','address'],
    array['staff','emergency_contact'], array['staff','photo_url'], array['staff','bank_account_name'], array['staff','bank_account_last4'],
    array['staff','ifsc'], array['staff','upi_id'],
    array['staff_history','note'], array['staff_salary_history','reason'],
    array['staff_attendance','note'], array['leave_requests','reason'], array['leave_requests','decision_note'],
    array['attendance_requests','reason'], array['attendance_requests','decision_note'],
    array['student_attendance','note'], array['session_overrides','note'],
    array['fee_charges','cancel_reason'], array['fee_adjustments','reason'],
    array['payments','reference_no'], array['payments','payer_name'], array['payments','remarks'], array['payments','void_reason'],
    array['assessment_results','remark'], array['student_ratings','comment'],
    array['hostel_wardens','name'], array['hostel_wardens','phone'], array['hostel_allocations','remarks'],
    array['salary_advances','note'],
    array['payslips','staff_name'], array['payslips','payment_reference'], array['payslips','remarks'],
    array['expenses','description'], array['expenses','paid_to'], array['expenses','reference'],
    array['communication_log','to_name'], array['communication_log','to_phone'], array['communication_log','message']
  ];
begin
  foreach c slice 1 in array cols loop
    execute format('comment on column tuitionhub.%I.%I is %L', c[1], c[2], 'ENCRYPTED (AES-256-GCM, per-institution key, written by the API)');
  end loop;
end $$;

-- ---------------------------------------------------------------- 4. company console cannot read client tables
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
    execute format('drop policy if exists tenant_rows on tuitionhub.%I', t);
    execute format('create policy tenant_rows on tuitionhub.%I using (institution_id = tuitionhub.current_institution()) '
                   'with check (institution_id = tuitionhub.current_institution())', t);
  end loop;
end $$;

-- Change history of client tables is visible only to that institution.
-- The company sees history only for company-level rows (institution_id is null).
drop policy if exists tenant_rows on row_history;
create policy tenant_rows on row_history
  using (institution_id = current_institution() or (is_platform() and institution_id is null))
  with check (institution_id is not distinct from current_institution() or is_platform());

-- The institution's own activity log stays private too; the company sees only company-level entries.
drop policy if exists tenant_rows on audit_log;
create policy tenant_rows on audit_log
  using (institution_id = current_institution() or (is_platform() and institution_id is null))
  with check (is_platform() or institution_id = current_institution());

-- Owner console: numbers only. Runs with the owner's rights but returns nothing but counts,
-- and only the company console or the institution itself may call it.
create or replace function tuitionhub.institution_usage(p_institution uuid)
returns table (students bigint, staff bigint, hostels bigint, beds bigint, payments bigint, last_activity_at timestamptz)
language plpgsql volatile security definer set search_path = tuitionhub, public as $$
declare
  prev_inst text := current_setting('app.institution_id', true);
  prev_pf   text := current_setting('app.platform', true);
begin
  if not (is_platform() or p_institution = current_institution()) then
    raise exception 'not allowed';
  end if;
  perform set_config('app.platform', '', true);
  perform set_config('app.institution_id', p_institution::text, true);
  return query select
    (select count(*) from tuitionhub.students s where s.status = 'ACTIVE'),
    (select count(*) from tuitionhub.staff st where st.status = 'ACTIVE'),
    (select count(*) from tuitionhub.hostels h),
    (select count(*) from tuitionhub.hostel_beds b),
    (select count(*) from tuitionhub.payments p where p.status = 'ACTIVE'),
    (select max(a.at) from tuitionhub.audit_log a where a.institution_id = p_institution);
  perform set_config('app.platform', coalesce(prev_pf, ''), true);
  perform set_config('app.institution_id', coalesce(prev_inst, ''), true);
end $$;
revoke all on function tuitionhub.institution_usage(uuid) from public;

-- ---------------------------------------------------------------- permissions for the API login
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'tuitionhub_app') then
    execute 'grant select, insert, update on tuitionhub.institution_keys to tuitionhub_app';
    execute 'revoke delete on tuitionhub.institution_keys from tuitionhub_app';   -- losing a key = losing the data
    execute 'grant execute on function tuitionhub.institution_usage(uuid) to tuitionhub_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema tuitionhub from anon, authenticated';
    execute 'revoke all on all functions in schema tuitionhub from anon, authenticated';
  end if;
end $$;
