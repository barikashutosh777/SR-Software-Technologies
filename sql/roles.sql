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
