-- RLS tests for public.profiles (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

-- Three auth users: Ana and Bruno have profiles, Carla doesn't yet.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'ana@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'bruno@test.local'),
  ('33333333-3333-3333-3333-333333333333', 'carla@test.local');

insert into public.profiles (id, display_name, position) values
  ('11111111-1111-1111-1111-111111111111', 'Ana', 'mid'),
  ('22222222-2222-2222-2222-222222222222', 'Bruno', 'gk');

-- Data API grants: the hosted project only exposes what is granted explicitly.
select table_privs_are('public', 'profiles', 'authenticated', array['SELECT', 'INSERT', 'UPDATE'],
  'logged-in players can read, create and update profiles (RLS picks the rows)');
select table_privs_are('public', 'profiles', 'anon', array[]::text[],
  'logged-out visitors have no access to profiles');
select ok(
  not exists (
    select 1 from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole and n.nspname = 'public'
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
      and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'EXECUTE')
  ),
  'new tables and functions in public are not exposed to the app until granted'
);

-- Act as Ana.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select results_eq(
  'select display_name from public.profiles',
  $$ values ('Ana'::text) $$,
  'a player only sees their own profile (until teams exist)'
);

-- RLS hides Bruno's row from Ana, so this update matches nothing (checked at the end as admin).
update public.profiles set display_name = 'Hacked'
where id = '22222222-2222-2222-2222-222222222222';

select throws_ok(
  $$ insert into public.profiles (id, display_name) values ('33333333-3333-3333-3333-333333333333', 'Carla') $$,
  '42501',
  null,
  'a player cannot create a profile for someone else'
);

select lives_ok(
  $$ update public.profiles set display_name = 'Ana M.' where id = '11111111-1111-1111-1111-111111111111' $$,
  'a player can rename themselves'
);

select throws_ok(
  $$ update public.profiles set position = 'striker' where id = '11111111-1111-1111-1111-111111111111' $$,
  '23514',
  null,
  'position must be one we know'
);

select lives_ok(
  $$ update public.profiles set position = p from unnest(array['gk', 'def', 'mid', 'fwd', 'fixo', 'ala', 'pivo', 'any']) p
     where id = '11111111-1111-1111-1111-111111111111' $$,
  'football, futsal and "any except goalkeeper" are all accepted'
);

-- Logged-out visitors.
reset role;
set local role anon;
select throws_ok(
  'select * from public.profiles',
  '42501',
  null,
  'logged-out visitors cannot read profiles'
);

-- Back to admin to check nothing leaked through.
reset role;
select is(
  (select display_name from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  'Bruno',
  'a player cannot change someone else''s profile'
);

select * from finish();
rollback;
