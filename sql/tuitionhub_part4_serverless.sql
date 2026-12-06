-- =====================================================================================
-- TuitionHub - PART 4 DATABASE SCRIPT: captcha and rate-limit storage for serverless hosting
-- (= Flyway migration V6__serverless_state.sql in the Spring Boot project)
--
-- Run AFTER parts 1-3. Safe to run more than once.
-- Also fixes the change-history trigger from part 2 (password changes failed).
-- On Vercel each request can run on a different machine, so captcha answers and "too many attempts"
-- counters are kept in the database instead of in memory. The Spring Boot API ignores these tables.
-- =====================================================================================
set search_path = tuitionhub, public;
set client_min_messages = warning;

create table if not exists captcha_challenges (
  id          text primary key,
  code_hash   text not null,               -- SHA-256 of id:number; the number itself is never stored
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists captcha_expires on captcha_challenges (expires_at);

create table if not exists rate_limit_hits (
  id    bigserial primary key,
  key   text not null,                     -- e.g. otp:phone10:+9198..., login:ip:1.2.3.4
  at    timestamptz not null default now()
);
create index if not exists rate_limit_key_at on rate_limit_hits (key, at desc);
create index if not exists rate_limit_at on rate_limit_hits (at);

-- FIX for part 2: the change-history trigger failed when a password was changed
-- ("malformed array literal: password_changed"). Same function, corrected.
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

-- Only the API's system context may touch these tables.
do $$
declare t text;
begin
  foreach t in array array['captcha_challenges','rate_limit_hits'] loop
    execute format('alter table tuitionhub.%I enable row level security', t);
    execute format('alter table tuitionhub.%I force row level security', t);
    execute format('drop policy if exists platform_only on tuitionhub.%I', t);
    execute format('create policy platform_only on tuitionhub.%I using (tuitionhub.is_platform()) with check (tuitionhub.is_platform())', t);
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'tuitionhub_app') then
    execute 'grant select, insert, update, delete on tuitionhub.captcha_challenges, tuitionhub.rate_limit_hits to tuitionhub_app';
    execute 'grant usage, select on sequence tuitionhub.rate_limit_hits_id_seq to tuitionhub_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on tuitionhub.captcha_challenges, tuitionhub.rate_limit_hits from anon, authenticated';
  end if;
end $$;
