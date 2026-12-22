-- M0: explicit Data API grants.
-- New hosted Supabase projects no longer give anon/authenticated/service_role access to new
-- tables and functions automatically: exposure is opt-in. The local stack still does.
-- The first block makes every database behave like the hosted one, so a missing grant
-- fails the local tests instead of failing in production.
-- From now on, every migration grants what its own tables and functions need.

alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke usage, select, update on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from public;

-- profiles: take back whatever the old default gave, then grant exactly what the app uses.
-- RLS still decides which rows. No delete: the profile goes when the auth user is deleted.
revoke all on public.profiles from anon, authenticated, service_role;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
