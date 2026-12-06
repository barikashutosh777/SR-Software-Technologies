-- =====================================================================================
-- TuitionHub - COMPLETE DATABASE SCRIPT (PostgreSQL 15+ / Supabase / AWS RDS)
-- SR Software Technologies
--
-- Run this whole file ONCE in the Supabase SQL editor (or psql as the postgres / master user)
-- on an empty database. It does the same as the API's Flyway migrations V1-V3 plus db/roles.sql,
-- and optionally creates your first super admin.
--
-- BEFORE RUNNING, edit:
--   1) PART 4: replace CHANGE_ME_STRONG_PASSWORD with a long random password (goes in DB_APP_PASSWORD)
--   2) PART 5 (optional): your super admin name, email, mobile and password - or leave it commented
--      and use the BOOTSTRAP_ADMIN_* variables on first start instead.
--
-- After running it, the API sees the existing tables, records them as version 3 and only runs
-- newer migrations (spring.flyway.baseline-on-migrate=true, baseline-version=3).
-- =====================================================================================

begin;

-- =====================================================================================
-- PART 1: schema, tables, row-level security  (= V1__core_security_schema.sql)
-- =====================================================================================
-- TuitionHub core schema: tenants, users, auth, OTP, audit, subscriptions, owner billing.
-- Everything lives in its own schema so Supabase's auto-generated public REST API never exposes it.
-- Works the same on Supabase Postgres and AWS RDS / Aurora PostgreSQL (15+).

create schema if not exists tuitionhub;
set search_path = tuitionhub;

create extension if not exists pgcrypto with schema public;   -- gen_random_uuid()

-- Request context used by row-level security. The API sets these per transaction:
--   app.institution_id = the caller's institution (uuid) or ''
--   app.platform       = 'on' only for app-owner / system operations
create or replace function tuitionhub.current_institution() returns uuid
  language sql stable as $$ select nullif(current_setting('app.institution_id', true), '')::uuid $$;
create or replace function tuitionhub.is_platform() returns boolean
  language sql stable as $$ select coalesce(current_setting('app.platform', true), '') = 'on' $$;

-- ---------------------------------------------------------------- plans & company config
create table plans (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(name) between 2 and 80),
  description   text,
  modules       text[] not null default '{}',
  monthly_price numeric(12,2) not null default 0 check (monthly_price >= 0),
  yearly_price  numeric(12,2) not null default 0 check (yearly_price >= 0),
  max_students  int check (max_students is null or max_students > 0),
  max_staff     int check (max_staff is null or max_staff > 0),
  trial_days    int not null default 30 check (trial_days between 0 and 365),
  is_active     boolean not null default true,
  is_default    boolean not null default false,
  created_at    timestamptz not null default now()
);
create unique index plans_one_default on plans (is_default) where is_default;

create table platform_config (
  key        text primary key,          -- 'settings', 'site'
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- ---------------------------------------------------------------- institutions (tenants)
create table institutions (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$'),
  name            text not null check (length(name) between 2 and 120),
  type            text not null check (type in ('TUITION','COACHING','SCHOOL','COLLEGE')),
  email           text not null,
  phone           text not null,
  address text, city text, state text, pincode text,
  status          text not null default 'ACTIVE' check (status in ('PENDING','ACTIVE','SUSPENDED')),
  setup_completed boolean not null default false,
  setup_step      int not null default 0,
  branding        jsonb not null default '{}'::jsonb,
  settings        jsonb not null default '{}'::jsonb,
  -- subscription (one current subscription per institution; history in subscription_events)
  plan_id         uuid references plans(id),
  plan_name       text not null,
  modules         text[] not null default '{}',
  is_trial        boolean not null default true,
  valid_until     date not null,
  max_students    int,
  max_staff       int,
  sub_notes       text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- users (company team has institution_id NULL)
create table app_users (
  id              uuid primary key default gen_random_uuid(),
  institution_id  uuid references institutions(id) on delete cascade,
  name            text not null check (length(name) between 2 and 80),
  email           text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone           text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),   -- E.164
  phone_verified  boolean not null default false,
  roles           text[] not null,
  status          text not null default 'ACTIVE' check (status in ('ACTIVE','INVITED','DISABLED')),
  password_hash   text,
  failed_logins   int not null default 0,
  locked_until    timestamptz,
  token_version   int not null default 0,          -- bump to log the user out everywhere
  last_login_at   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index app_users_email_per_tenant on app_users (institution_id, lower(email)) where institution_id is not null;
create unique index app_users_email_company   on app_users (lower(email)) where institution_id is null;
create index app_users_email on app_users (lower(email));

create table refresh_tokens (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references app_users(id) on delete cascade,
  institution_id uuid,
  token_hash     text not null unique,               -- SHA-256 of the random token; the token itself is never stored
  family_id      uuid not null,                      -- reuse of a rotated token revokes the whole family
  expires_at     timestamptz not null,
  revoked_at     timestamptz,
  replaced_by    uuid,
  user_agent     text,
  ip             text,
  created_at     timestamptz not null default now()
);
create index refresh_tokens_user on refresh_tokens (user_id);

create table invites (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid references institutions(id) on delete cascade,
  name           text not null,
  email          text not null,
  phone          text not null,
  roles          text[] not null,
  token_hash     text not null unique,
  expires_at     timestamptz not null,
  accepted_at    timestamptz,
  revoked_at     timestamptz,
  created_by     uuid,
  created_at     timestamptz not null default now()
);

-- OTP challenges. With Twilio Verify the code lives at Twilio; we keep only the challenge metadata.
create table otp_challenges (
  id             uuid primary key default gen_random_uuid(),
  phone          text not null,
  purpose        text not null check (purpose in ('REGISTER','LOGIN','RESET_PASSWORD','ACCEPT_INVITE','VERIFY_PHONE')),
  provider       text not null,                      -- TWILIO_VERIFY | DEV
  code_hash      text,                                -- only for DEV provider
  attempts       int not null default 0,
  max_attempts   int not null default 5,
  expires_at     timestamptz not null,
  verified_at    timestamptz,
  consumed_at    timestamptz,
  user_id        uuid,
  institution_id uuid,
  created_ip     text,
  created_at     timestamptz not null default now()
);
create index otp_phone_recent on otp_challenges (phone, created_at desc);

-- ---------------------------------------------------------------- audit & subscription history & owner billing
create table audit_log (
  id             bigserial primary key,
  institution_id uuid,
  user_id        uuid,
  user_name      text,
  action         text not null,
  entity         text not null,
  entity_id      text,
  summary        text not null,
  ip             text,
  at             timestamptz not null default now()
);
create index audit_tenant_at on audit_log (institution_id, at desc);

create table subscription_events (
  id             uuid primary key default gen_random_uuid(),
  institution_id uuid not null references institutions(id) on delete cascade,
  at             timestamptz not null default now(),
  type           text not null,
  description    text not null,
  by_name        text not null,
  amount         numeric(12,2),
  months         int,
  valid_until    date
);
create index sub_events_inst on subscription_events (institution_id, at desc);

create table billing_requests (
  id               uuid primary key default gen_random_uuid(),
  institution_id   uuid not null references institutions(id) on delete cascade,
  status           text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  plan_id          uuid not null references plans(id),
  plan_name        text not null,
  cycle            text not null check (cycle in ('MONTHLY','YEARLY')),
  periods          int not null,
  months           int not null,
  base_amount      numeric(12,2) not null,
  discount_percent numeric(5,2) not null default 0,
  discount         numeric(12,2) not null default 0,
  gst              numeric(12,2) not null default 0,
  total            numeric(12,2) not null,
  offer_code       text,
  offer_title      text,
  mode             text not null check (mode in ('UPI','BANK_TRANSFER','CASH','CHEQUE')),
  reference        text not null,
  paid_on          date not null,
  payer_name       text not null,
  note             text,
  submitted_by     text not null,
  submitted_at     timestamptz not null default now(),
  decided_by       text,
  decided_at       timestamptz,
  decision_note    text
);
create unique index billing_ref_unique on billing_requests (reference) where status <> 'REJECTED';
create unique index billing_one_pending on billing_requests (institution_id) where status = 'PENDING';

-- ---------------------------------------------------------------- row-level security
-- FORCE makes RLS apply to the table owner too. The app must connect as a role WITHOUT bypassrls (see db/roles.sql).
do $$
declare t text;
begin
  foreach t in array array['institutions','app_users','refresh_tokens','invites','otp_challenges','audit_log','subscription_events','billing_requests','plans','platform_config'] loop
    execute format('alter table tuitionhub.%I enable row level security', t);
    execute format('alter table tuitionhub.%I force row level security', t);
  end loop;
end $$;

create policy tenant_rows on institutions        using (is_platform() or id = current_institution()) with check (is_platform());
create policy tenant_rows on app_users           using (is_platform() or institution_id = current_institution()) with check (is_platform() or institution_id = current_institution());
create policy tenant_rows on refresh_tokens      using (is_platform() or institution_id = current_institution()) with check (is_platform() or institution_id = current_institution());
create policy tenant_rows on invites             using (is_platform() or institution_id = current_institution()) with check (is_platform() or institution_id = current_institution());
create policy tenant_rows on otp_challenges      using (is_platform() or institution_id = current_institution()) with check (is_platform() or institution_id = current_institution());
create policy tenant_rows on audit_log           using (is_platform() or institution_id = current_institution()) with check (is_platform() or institution_id = current_institution());
create policy tenant_rows on subscription_events using (is_platform() or institution_id = current_institution()) with check (is_platform());
create policy tenant_rows on billing_requests    using (is_platform() or institution_id = current_institution()) with check (is_platform() or institution_id = current_institution());
-- Plans and company config are readable by everyone signed in; only the platform context may change them.
create policy read_all  on plans           for select using (true);
create policy write_pf  on plans           for all using (is_platform()) with check (is_platform());
create policy read_all  on platform_config for select using (true);
create policy write_pf  on platform_config for all using (is_platform()) with check (is_platform());

-- =====================================================================================
-- PART 2: plans and company settings  (= V2__seed_plans_and_settings.sql)
-- =====================================================================================
set search_path = tuitionhub;
select set_config('app.platform', 'on', true);

insert into plans (name, description, modules, monthly_price, yearly_price, max_students, max_staff, trial_days, is_active, is_default) values
 ('Complete',            'Everything: students, fees, attendance, tests, staff, payroll, expenses and hostel.', '{STUDENTS,FEES,STAFF,PAYROLL,EXPENSES,HOSTEL}', 2999, 29990, null, null, 30, true, true),
 ('Students & Fees',     'Admissions, attendance, timetable, tests and fee collection.',                          '{STUDENTS,FEES}',                            999,  9990, 500,  null, 30, true, false),
 ('Staff & Payroll',     'Teacher and staff attendance, leave and salary.',                                      '{STAFF,PAYROLL}',                            799,  7990, null, 50,   30, true, false),
 ('Hostel',              'Hostels, rooms, colour-coded beds, allocations and rent.',                               '{STUDENTS,FEES,HOSTEL}',                     999,  9990, null, null, 30, true, false);

insert into platform_config (key, value, updated_by) values ('settings', jsonb_build_object(
  'companyName', 'SR Software Technologies',
  'address', 'Peenya 2nd Stage, Bengaluru, Karnataka 560058',
  'supportEmail', 'support@example.com',
  'supportPhone', '+91 90000 00000',
  'website', '',
  'logoUrl', null,
  'defaultTrialDays', 30,
  'expiryGraceDays', 0,
  'gstPercent', 0,
  'announcement', jsonb_build_object('active', false, 'text', '', 'level', 'info')
), 'migration');

-- =====================================================================================
-- PART 3: SMS-code context and invite links  (= V3__otp_context_and_invites.sql)
-- =====================================================================================
-- OTP challenges carry what they were started for (for example the invite id or the email being reset),
-- so a code can only finish the exact flow it was sent for.
set search_path = tuitionhub;
alter table otp_challenges add column context jsonb not null default '{}'::jsonb;

-- Invites point at the user row they activate. kind = INVITE (new account) or RESET (owner/team password reset link).
alter table invites add column user_id uuid references app_users(id) on delete cascade;
alter table invites add column kind text not null default 'INVITE' check (kind in ('INVITE','RESET'));
create index invites_user on invites (user_id);

-- Housekeeping indexes for the cleanup job.
create index otp_expires on otp_challenges (expires_at);
create index refresh_expires on refresh_tokens (expires_at);

-- =====================================================================================
-- PART 4: runtime login for the API (= db/roles.sql)
-- =====================================================================================
-- Run ONCE in the Supabase SQL editor (or psql on AWS) as the postgres/admin user, AFTER the first deploy has run the migrations.
-- Creates the login the API uses at runtime. It cannot bypass row-level security and cannot change the schema.
-- Replace CHANGE_ME_STRONG_PASSWORD with a long random password and put it in DB_APP_PASSWORD.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'tuitionhub_app') then
    create role tuitionhub_app login password 'CHANGE_ME_STRONG_PASSWORD' nobypassrls nocreatedb nocreaterole;
  end if;
end $$;

grant usage on schema tuitionhub to tuitionhub_app;
grant select, insert, update, delete on all tables in schema tuitionhub to tuitionhub_app;
grant usage, select on all sequences in schema tuitionhub to tuitionhub_app;
grant execute on all functions in schema tuitionhub to tuitionhub_app;
alter default privileges in schema tuitionhub grant select, insert, update, delete on tables to tuitionhub_app;
alter default privileges in schema tuitionhub grant usage, select on sequences to tuitionhub_app;
alter default privileges in schema tuitionhub grant execute on functions to tuitionhub_app;

-- Supabase only: make sure the public API roles can never see this schema.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema tuitionhub from anon, authenticated';
    execute 'revoke all on all tables in schema tuitionhub from anon, authenticated';
  end if;
end $$;

-- The audit log is append-only for the app.
revoke update, delete on tuitionhub.audit_log from tuitionhub_app;

-- =====================================================================================
-- PART 5 (optional): first super admin. Remove the leading "--" on the lines below and edit the values.
-- The password is stored as a BCrypt hash (same format the API uses). Mobile must be +91XXXXXXXXXX.
-- Twilio trial accounts can only send SMS to numbers you have verified in Twilio.
-- =====================================================================================
set search_path = tuitionhub, public, extensions;
select set_config('app.platform', 'on', true);
-- insert into tuitionhub.app_users (institution_id, name, email, phone, phone_verified, roles, status, password_hash)
-- values (null, 'Your Name', 'you@yourcompany.in', '+919876543210', false, '{SUPER_ADMIN}', 'ACTIVE',
--         crypt('Your#Strong2026Password', gen_salt('bf', 12)));

commit;

-- Check (should list 4 plans and 10 tables):
-- select name, monthly_price from tuitionhub.plans;
-- select tablename, rowsecurity from pg_tables where schemaname = 'tuitionhub';
