-- Teams: who can see and change what (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(62);

-- Ana makes the team, Bruno and Carla join, Diogo stays outside.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 20) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    case n when 1 then 'Ana' when 2 then 'Bruno' when 3 then 'Carla' when 4 then 'Diogo' else 'Jogador ' || n end, 'mid'
  from generate_series(1, 19) n; -- 20 has no profile yet

create function pg_temp.uid(n int) returns uuid language sql as
  $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.team() returns uuid language sql as $$ select current_setting('test.team')::uuid $$;
create function pg_temp.code() returns text language sql as $$ select current_setting('test.code') $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------- nothing is open to logged-out visitors ----------
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
       and p.proname <> all (array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) $$,
  'logged-out visitors can''t call any of our functions, besides the tournaments'' public ones');
select is_empty(
  $$ select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity $$,
  'every table has row level security on');
select table_privs_are('public', t, 'authenticated', array['SELECT'], t || ' is read-only for the app')
  from unnest(array['teams', 'team_members', 'member_ratings', 'team_invites']) t;
select table_privs_are('public', t, 'anon', array[]::text[], t || ' is closed to logged-out visitors')
  from unnest(array['teams', 'team_members', 'member_ratings', 'team_invites']) t;

-- ---------- creating a team ----------
select pg_temp.act_as(1);
select lives_ok($$ select set_config('test.team', public.create_team('  Quintas FC ', 'Lisboa')::text, true) $$, 'a player creates a team');
select results_eq(
  'select name, admin_id, captain_id, max_members::int, subscription_status from public.teams',
  $$ values ('Quintas FC'::text, pg_temp.uid(1), pg_temp.uid(1), 15, 'trial'::text) $$,
  'the creator is admin and captain, with 15 places and a trial');
select ok((select trial_ends_at between now() + interval '14 days 23 hours' and now() + interval '15 days 1 hour' from public.teams), 'the trial lasts 15 days');
select set_config('test.code', (select code from public.team_invites), true);
select matches(pg_temp.code(), '^[2-9A-HJ-NP-Z]{8}$', 'the team gets an invite code');
select throws_ok($$ select public.create_team(' x ', 'Lisboa') $$, '23514', null, 'a team needs a proper name');
select throws_ok($$ update public.teams set max_members = 99 $$, '42501', null, 'the admin can''t raise the member limit');
select throws_ok($$ update public.teams set trial_ends_at = now() + interval '9 years' $$, '42501', null, 'the admin can''t extend the trial');
select throws_ok($$ insert into public.team_members (team_id, user_id) values (pg_temp.team(), pg_temp.uid(2)) $$, '42501', null, 'nobody is added to a team directly');
select pg_temp.act_as(20);
select throws_ok($$ select public.create_team('Sem perfil', 'Lisboa') $$, 'P0001', 'no_profile', 'a team needs someone with a profile');

-- ---------- outsiders see nothing, except through the invite ----------
select pg_temp.act_as(4);
select is_empty('select 1 from public.teams', 'an outsider sees no team');
select is_empty('select 1 from public.team_members', 'an outsider sees no members');
select is_empty('select 1 from public.team_invites', 'an outsider sees no invite code');
select results_eq('select display_name from public.profiles', $$ values ('Diogo'::text) $$, 'an outsider only sees their own profile');
select results_eq(
  'select name, city, members::int, admin_name, already_member from public.invite_preview(lower(pg_temp.code()))',
  $$ values ('Quintas FC'::text, 'Lisboa'::text, 1, 'Ana'::text, false) $$,
  'the invite shows the team before joining, in any letter case');
select is_empty($$ select 1 from public.invite_preview('ZZZZZZZZ') $$, 'an unknown code shows nothing');
select throws_ok($$ select public.join_team('ZZZZZZZZ') $$, 'P0001', 'invite_not_found', 'an unknown code lets nobody in');
select throws_ok($$ select public.leave_team(pg_temp.team()) $$, 'P0001', 'not_member', 'an outsider has nothing to leave');

-- ---------- joining ----------
select pg_temp.act_as(2);
select is((select public.join_team(' ' || lower(pg_temp.code()) || ' ')), pg_temp.team(), 'Bruno joins with the code');
select is((select public.join_team(pg_temp.code())), pg_temp.team(), 'opening the link again changes nothing');
select pg_temp.act_as(3);
select lives_ok('select public.join_team(pg_temp.code())', 'Carla joins too');
select results_eq('select display_name from public.profiles order by 1', $$ values ('Ana'::text), ('Bruno'), ('Carla') $$, 'teammates see each other''s names, and nobody else''s');
select is((select count(*)::int from public.team_members), 3, 'a member sees who is in the team');

-- ---------- what a plain member can't do ----------
select throws_ok($$ select public.set_captain(pg_temp.team(), pg_temp.uid(3)) $$, '42501', 'not_admin', 'a member can''t make themselves captain');
select throws_ok($$ select public.transfer_admin(pg_temp.team(), pg_temp.uid(3)) $$, '42501', 'not_admin', 'a member can''t take over as admin');
select throws_ok($$ select public.remove_member(pg_temp.team(), pg_temp.uid(2)) $$, '42501', 'not_admin', 'a member can''t remove anyone');
select throws_ok($$ select public.renew_invite(pg_temp.team()) $$, '42501', 'not_admin', 'a member can''t renew the invite');
select throws_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(3), 10) $$, '42501', 'not_captain', 'a member can''t score anyone');

-- ---------- the captain's score ----------
select pg_temp.act_as(1);
select lives_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(2), 7) $$, 'the captain scores a player');
select lives_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(2), 8) $$, 'and changes the score');
select throws_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(2), 11) $$, '23514', null, 'a score is at most 10');
select throws_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(2), 0) $$, '23514', null, 'and at least 1');
select throws_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(4), 5) $$, 'P0001', 'not_member', 'only members get a score');
select results_eq('select user_id, score::int from public.member_ratings', $$ values (pg_temp.uid(2), 8) $$, 'the captain sees the scores');
select pg_temp.act_as(2);
select is_empty('select 1 from public.member_ratings', 'a member sees no scores, not even their own');

-- ---------- captain and admin are different people ----------
select pg_temp.act_as(1);
select throws_ok($$ select public.set_captain(pg_temp.team(), pg_temp.uid(4)) $$, 'P0001', 'not_member', 'the captain has to be in the team');
select lives_ok($$ select public.set_captain(pg_temp.team(), pg_temp.uid(3)) $$, 'the admin makes Carla captain');
select is((select count(*)::int from public.member_ratings), 1, 'an admin who isn''t captain still sees the scores');
select throws_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(2), 3) $$, '42501', 'not_captain', 'but can''t change them');
select pg_temp.act_as(3);
select lives_ok($$ select public.set_rating(pg_temp.team(), pg_temp.uid(1), 9) $$, 'the new captain gives scores');
select throws_ok($$ select public.remove_member(pg_temp.team(), pg_temp.uid(2)) $$, '42501', 'not_admin', 'the captain can''t remove members');

-- ---------- leaving and removing ----------
select pg_temp.act_as(1);
select throws_ok($$ select public.leave_team(pg_temp.team()) $$, 'P0001', 'admin_must_hand_over', 'the admin can''t walk away from a team with members');
select throws_ok($$ select public.remove_member(pg_temp.team(), pg_temp.uid(1)) $$, 'P0001', 'admin_must_hand_over', 'or remove themselves');
select pg_temp.act_as(3);
select public.leave_team(pg_temp.team());
select is_empty('select 1 from public.teams', 'someone who left no longer sees the team');
select pg_temp.act_as(1);
select is((select captain_id from public.teams), pg_temp.uid(1), 'when the captain leaves, the admin becomes captain');
select public.remove_member(pg_temp.team(), pg_temp.uid(2));
select results_eq('select user_id from public.member_ratings', $$ values (pg_temp.uid(1)) $$, 'removing a player deletes their score');

-- ---------- the 15 places ----------
reset role;
insert into public.team_members (team_id, user_id) select pg_temp.team(), pg_temp.uid(n) from generate_series(5, 18) n;
select pg_temp.act_as(4);
select throws_ok('select public.join_team(pg_temp.code())', 'P0001', 'team_full', 'the 16th player can''t join');
select pg_temp.act_as(5);
select lives_ok('select public.join_team(pg_temp.code())', 'a member can still open the link of a full team');

-- ---------- renewing the link, handing over, closing ----------
select pg_temp.act_as(1);
select isnt((select public.renew_invite(pg_temp.team())), pg_temp.code(), 'the admin renews the link');
select throws_ok('select public.join_team(pg_temp.code())', 'P0001', 'invite_not_found', 'the old link stops working');
select lives_ok($$ select public.transfer_admin(pg_temp.team(), pg_temp.uid(5)) $$, 'the admin hands over');

reset role;
select lives_ok('set constraints all immediate', 'the admin and captain are always members');
select throws_ok($$ delete from public.team_members where user_id = pg_temp.uid(5) $$, '23503', null, 'the admin''s membership can''t disappear on its own');
select * from finish();
rollback;
