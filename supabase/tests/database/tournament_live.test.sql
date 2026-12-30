-- Tournaments: matches while they're being played, the two parts and the break
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(88);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';

-- Ana organises. Bruno is a captain, Diogo is the referee, Eva is anyone else and Fábio a Gestor.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 6) n;
insert into public.profiles (id, display_name, position, created_at)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio'])[n], 'mid', '2036-01-01'
  from generate_series(1, 6) n;
insert into private.managers (user_id, is_owner, added_at) values ('00000000-0000-0000-0000-000000000006', true, '2036-01-01');

create function pg_temp.uid(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.visitor() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create function pg_temp.act_as_owner() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as $$ select current_setting('test.now')::timestamptz $$;
create or replace function private.lisbon_today() returns date language sql stable set search_path = '' as $$ select private.lisbon_day(private.clock()) $$;
create function pg_temp.time_is(day date, clock time default '12:00') returns void language sql as $$ select set_config('test.now', ((day + clock) at time zone 'Europe/Lisbon')::text, true) $$;
/* A tournament between A1, B1, C1 and so on, from Saturday 7 February 2037. */
create function pg_temp.new_one(p_key text, p_format text, p_teams int) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(1);
  perform pg_temp.keep(p_key, public.create_tournament('Taça ' || p_key, 'Pavilhão', '', '2037-02-07', p_format, true, true));
  perform public.add_tournament_teams(pg_temp.id(p_key), array(select chr(64 + n) || '1' from generate_series(1, p_teams) n));
end $$;
/* On one pitch, from 10:00 to 12:00. */
create function pg_temp.draw(p_key text, p_format text, p_minutes int, p_gap int, p_parts int, p_break int, p_weekly boolean default false) returns void language sql as
  $$ select public.plan_tournament(pg_temp.id(p_key), p_format, 1, 2, 2, true, '2037-02-07', '10:00', '12:00', p_weekly, 1, p_minutes, p_gap, false, p_parts => p_parts, p_break => p_break) $$;
/* As an app from before this sends it. */
create function pg_temp.old_draw(p_key text, p_format text, p_minutes int, p_gap int) returns void language sql as
  $$ select public.plan_tournament(p_id => pg_temp.id(p_key), p_format => p_format, p_legs => 1, p_groups => 2, p_through => 2, p_third => true, p_starts_on => '2037-02-07', p_first_time => '10:00',
       p_last_time => '12:00', p_weekly => false, p_pitches => 1, p_minutes => p_minutes, p_gap => p_gap, p_shuffle => false) $$;
create function pg_temp.publish(p_key text, p_teams int default 10) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(6);
  perform public.activate_tournament(gen_random_uuid(), pg_temp.id(p_key), p_teams, 1000, '');
  perform pg_temp.act_as(1);
end $$;
create function pg_temp.mine(p_key text) returns jsonb language sql as $$ select public.my_tournament(pg_temp.id(p_key)) $$;
create function pg_temp.page(p_key text) returns jsonb language plpgsql as $$
declare v_role text := current_setting('role'); v_claims text := current_setting('request.jwt.claims'); v jsonb;
begin
  perform pg_temp.visitor();
  v := public.tournament_page(pg_temp.code(p_key));
  perform set_config('role', v_role, true), set_config('request.jwt.claims', v_claims, true);
  return v;
end $$;
/* These read past the rules, to check what's stored. */
create function pg_temp.code(p_key text) returns text language sql security definer as $$ select code from private.tournaments where id = pg_temp.id(p_key) $$;
create function pg_temp.team(p_key text, p_name text) returns uuid language sql security definer as $$ select id from private.tournament_teams where tournament_id = pg_temp.id(p_key) and name = p_name $$;
create function pg_temp.match(p_key text, p_number int) returns private.tournament_matches language sql security definer as $$ select * from private.tournament_matches where tournament_id = pg_temp.id(p_key) and number = p_number $$;
create function pg_temp.helper_code(p_key text) returns text language sql security definer as $$ select code from private.tournament_helpers where tournament_id = pg_temp.id(p_key) limit 1 $$;
create function pg_temp.kickoffs(p_key text) returns text language sql security definer as
  $$ select string_agg(to_char(starts_at at time zone 'Europe/Lisbon', 'DD HH24:MI'), ', ' order by starts_at, number) from private.tournament_matches where tournament_id = pg_temp.id(p_key) $$;
create function pg_temp.step(p_key text, p_number int) returns text language sql security definer as $$ select private.match_step(pg_temp.match(p_key, p_number)) $$;
create function pg_temp.run(p_key text, p_number int, p_from text, p_to text) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin perform public.run_tournament_match(m.id, m.version, p_from, p_to); end $$;
create function pg_temp.score(p_key text, p_number int, p_home int, p_away int) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin perform public.save_tournament_result(m.id, p_home, p_away, m.version, p_scorers => '[]'); end $$;
create function pg_temp.clear(p_key text, p_number int) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin perform public.clear_tournament_result(m.id, m.version); end $$;
create function pg_temp.on_page(p_key text, p_number int) returns jsonb language sql as
  $$ select x from jsonb_array_elements(pg_temp.page(p_key) -> 'matches') x where (x ->> 'number')::int = p_number $$;
create function pg_temp.times(p_key text, p_number int) returns text language sql security definer as
  $$ select concat_ws(' ', to_char(m.started_at at time zone 'Europe/Lisbon', 'HH24:MI'), to_char(m.break_at at time zone 'Europe/Lisbon', 'HH24:MI'), to_char(m.second_at at time zone 'Europe/Lisbon', 'HH24:MI'))
     from (select (pg_temp.match(p_key, p_number)).*) m $$;
create function pg_temp.waiting(p_type text) returns bigint language sql security definer as
  $$ select count(*) from public.notifications n join private.notification_queue q on q.notification_id = n.id where n.type = p_type and q.done_at is null $$;
create function pg_temp.played(p_key text) returns bigint language sql as $$ select sum((x ->> 'played')::int) from jsonb_array_elements(pg_temp.mine(p_key) -> 'table') x $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.time_is('2037-02-01');

-- ---------- who can call what ----------

select set_eq(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ select s || '.' || f from unnest(array['public', 'private']) s, unnest(array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) f $$,
  'this opens nothing to logged-out visitors');
select is((select count(*) from pg_proc where proname = 'plan_tournament' and pronamespace = 'public'::regnamespace), 1::bigint, 'there''s only one way to draw, so an app from before still finds it');

-- ---------- the parts, the break and the times ----------

select pg_temp.new_one('a', 'league', 4);
select results_eq($$ select (pg_temp.mine('a') ->> 'parts')::int, (pg_temp.mine('a') ->> 'break_minutes')::int $$, $$ values (2, 5) $$, 'a new one starts with two parts and 5 minutes between them');
select pg_temp.draw('a', 'league', 30, 5, 2, 5);
select is(pg_temp.kickoffs('a'), '07 10:00, 07 10:40, 07 11:20, 07 12:00, 08 10:00, 08 10:40', '30 minutes of play, 5 of break and 5 until the next make 40 between matches');
select pg_temp.draw('a', 'league', 30, 5, 1, 5);
select is(pg_temp.kickoffs('a'), '07 10:00, 07 10:35, 07 11:10, 07 11:45, 08 10:00, 08 10:35', 'in one part there''s no break');
select is(pg_temp.mine('a') ->> 'break_minutes', '0', 'so none is kept');
select pg_temp.draw('a', 'league', 30, 10, 2, 0);
select is(pg_temp.kickoffs('a'), '07 10:00, 07 10:40, 07 11:20, 07 12:00, 08 10:00, 08 10:40', 'two parts one after the other also work');
select throws_ok($$ select pg_temp.draw('a', 'league', 30, 5, 3, 5) $$, '23514', null, 'three parts don''t');
select throws_ok($$ select pg_temp.draw('a', 'league', 30, 5, 2, 31) $$, '23514', null, 'nor does a break of more than half an hour');
select pg_temp.draw('a', 'league', 20, 5, 2, 15);
select pg_temp.old_draw('a', 'league', 20, 5);
select is(pg_temp.kickoffs('a'), '07 10:00, 07 10:40, 07 11:20, 07 12:00, 08 10:00, 08 10:40', 'an app from before changes the rest and leaves the break alone');
select pg_temp.new_one('b', 'league', 4);
select pg_temp.old_draw('b', 'league', 30, 5);
select is(pg_temp.kickoffs('b'), '07 10:00, 07 10:35, 07 11:10, 07 11:45, 08 10:00, 08 10:35', 'and makes a first draw with the times its form says');
select results_eq($$ select (pg_temp.mine('b') ->> 'parts')::int, (pg_temp.mine('b') ->> 'break_minutes')::int $$, $$ values (1, 0) $$, 'in one part');
select throws_ok($$ select pg_temp.draw('b', 'league', 120, 60, 2, 30, true); select public.plan_tournament(pg_temp.id('b'), 'league', 1, 2, 2, true, '2037-02-07', '23:00', '23:30', true, 1, 60, 0, false, 2, 5) $$,
  'P0001', 'round_too_long', 'the break counts for whether a round fits in its day');

-- ---------- starting a match ----------

select pg_temp.new_one('c', 'league', 4);
select pg_temp.draw('c', 'league', 30, 5, 2, 5);
select throws_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'P0001', 'tournament_not_published', 'nothing starts before it''s published');
select public.add_tournament_helper(pg_temp.id('c'), 'Diogo');
select set_config('test.helper', pg_temp.helper_code('c'), true);
select pg_temp.act_as(4);
select public.accept_tournament_help(current_setting('test.helper'));
select pg_temp.publish('c');
select pg_temp.time_is('2037-02-06', '23:59');
select throws_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'P0001', 'tournament_not_begun', 'nor the day before the tournament');
select pg_temp.time_is('2037-02-07', '00:01');
select lives_ok($$ select pg_temp.run('c', 3, 'waiting', 'first') $$, 'from the first day any match can start, also before its time');
select lives_ok($$ select pg_temp.run('c', 3, 'first', 'waiting') $$, 'and a start by mistake can be undone');
select is(pg_temp.times('c', 3), '', 'without leaving anything');

select pg_temp.time_is('2037-02-07', '10:02');
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'P0001', 'tournament_not_found', 'someone else can''t start it');
select pg_temp.act_as(6);
select throws_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'P0001', 'tournament_not_found', 'nor can a Gestor');
select pg_temp.visitor();
select throws_ok($$ select public.run_tournament_match(gen_random_uuid(), 0, 'waiting', 'first') $$, '42501', null, 'nor can a visitor');
select pg_temp.act_as(4);
select set_config('test.revision', pg_temp.page('c') ->> 'revision', true);
select lives_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'the referee starts it');
select is(pg_temp.step('c', 1), 'first', 'and it''s in the first part');
select is(pg_temp.on_page('c', 1) ->> 'started_at', '2037-02-07T10:02:00+00:00', 'the page says since when');
select isnt(pg_temp.page('c') ->> 'revision', current_setting('test.revision'), 'and knows there''s something new');
select results_eq($$ select (pg_temp.page('c') ->> 'match_minutes')::int, (pg_temp.page('c') ->> 'parts')::int, (pg_temp.page('c') ->> 'break_minutes')::int $$, $$ values (30, 2, 5) $$, 'with what the clock needs');
select ok(not pg_temp.on_page('c', 2) ? 'started_at', 'nothing about the ones that haven''t started');
select is(pg_temp.on_page('c', 1) -> 'home_goals', 'null'::jsonb, 'there''s no score yet');
select is(pg_temp.on_page('c', 1) ->> 'version', '0', 'starting isn''t a change to the result');
select is(pg_temp.page('c') ->> 'state', 'live', 'the tournament is still on');

-- ---------- the steps ----------

select pg_temp.time_is('2037-02-07', '10:05');
select lives_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'a second person tapping the same');
select is(pg_temp.times('c', 1), '10:02', 'doesn''t start the clock again');
select throws_ok($$ select pg_temp.run('c', 1, 'first', 'second') $$, 'P0001', 'tournament_changed', 'there''s no second part without the break');
select throws_ok($$ select pg_temp.run('c', 1, 'break', 'second') $$, 'P0001', 'tournament_changed', 'nor from a step it isn''t in');
select throws_ok($$ select pg_temp.run('c', 1, 'first', 'over') $$, 'P0001', 'tournament_changed', 'only a result ends it');
select throws_ok($$ select pg_temp.run('c', 1, 'first', null) $$, 'P0001', 'tournament_changed', 'nothing isn''t a step');
select pg_temp.time_is('2037-02-07', '10:17');
select pg_temp.run('c', 1, 'first', 'break');
select is(pg_temp.times('c', 1), '10:02 10:17', 'the break');
select pg_temp.time_is('2037-02-07', '10:18');
select pg_temp.run('c', 1, 'break', 'first');
select is(pg_temp.times('c', 1), '10:02', 'undone, the first part goes on with its clock');
select pg_temp.time_is('2037-02-07', '10:19');
select pg_temp.run('c', 1, 'first', 'break');
select pg_temp.time_is('2037-02-07', '10:24');
select pg_temp.run('c', 1, 'break', 'second');
select is(pg_temp.times('c', 1), '10:02 10:19 10:24', 'the second part');
select throws_ok($$ select pg_temp.run('c', 1, 'first', 'break') $$, 'P0001', 'tournament_changed', 'a phone that''s behind doesn''t take it back to the break');
select is(pg_temp.times('c', 1), '10:02 10:19 10:24', 'so nothing changed');
select pg_temp.run('c', 1, 'second', 'break');
select is(pg_temp.times('c', 1), '10:02 10:19', 'undone on purpose, it''s the break again');
select pg_temp.run('c', 1, 'break', 'second');
select results_eq($$ select x ->> 'started_at' is not null, x ->> 'break_at' is not null, x ->> 'second_at' is not null from (select pg_temp.on_page('c', 1) as x) y $$, $$ values (true, true, true) $$, 'the page has the three');

-- ---------- while it's being played ----------

select pg_temp.act_as(1);
select is(pg_temp.played('c'), 0::numeric::bigint, 'it doesn''t count in the table');
select throws_ok($$ select pg_temp.draw('c', 'league', 30, 5, 2, 5) $$, 'P0001', 'tournament_started', 'the organiser can''t draw again');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('c'), array['Z1']) $$, 'P0001', 'tournament_started', 'nor add a team');
select throws_ok($$ select public.remove_tournament_team(pg_temp.team('c', 'A1')) $$, 'P0001', 'tournament_started', 'nor take one out');
select throws_ok($$ select public.swap_tournament_teams(pg_temp.id('c'), pg_temp.team('c', 'A1'), pg_temp.team('c', 'B1')) $$, 'P0001', 'tournament_started', 'nor swap two');
select throws_ok($$ select public.update_tournament(pg_temp.id('c'), 'Taça c', 'Pavilhão', '', '2037-02-08') $$, 'P0001', 'tournament_started', 'nor change the first day');
select lives_ok($$ select public.update_tournament(pg_temp.id('c'), 'Taça C', 'Campo', '', '2037-02-07') $$, 'the name and the place are fine');
select throws_ok($$ select public.request_tournament(pg_temp.id('c'), 12, true) $$, 'P0001', 'tournament_started', 'nor ask for more places');
select throws_ok($$ select pg_temp.publish('c', 12) $$, 'P0001', 'tournament_started', 'and a Gestor can''t give them');
select pg_temp.act_as(1);
select throws_ok($$ select public.move_tournament_match((pg_temp.match('c', 1)).id, '2037-02-07', '15:00', 1) $$, 'P0001', 'match_playing', 'the match can''t change its time');
select lives_ok($$ select public.move_tournament_match((pg_temp.match('c', 2)).id, '2037-02-07', '15:00', 1) $$, 'the others can');
select lives_ok($$ select pg_temp.run('c', 2, 'waiting', 'first') $$, 'two can be played at the same time');

-- ---------- the result ends it ----------

select pg_temp.act_as(4);
select lives_ok($$ select public.save_tournament_result((pg_temp.match('c', 1)).id, 2, 1, 0, p_scorers => '[{"side":"home","name":"Rui","goals":2}]') $$, 'the referee writes the result with what was on the screen before it started');
select is(pg_temp.step('c', 1), 'over', 'that ends it');
select is(pg_temp.times('c', 1), '', 'it''s not being played any more');
select ok(not pg_temp.on_page('c', 1) ? 'started_at', 'nor on the page');
select throws_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'P0001', 'tournament_changed', 'it doesn''t start with a result');
select pg_temp.clear('c', 1);
select is(pg_temp.step('c', 1), 'waiting', 'without the result it''s back to not having started');
select lives_ok($$ select pg_temp.run('c', 1, 'waiting', 'first') $$, 'so it can start');
select throws_ok($$ select public.run_tournament_match((pg_temp.match('c', 1)).id, 0, 'first', 'break') $$, 'P0001', 'tournament_changed', 'a screen from before the result was taken out has to refresh');
select lives_ok($$ select public.save_tournament_result((pg_temp.match('c', 1)).id, null, null, (pg_temp.match('c', 1)).version, p_no_show => 'away') $$, 'a team that didn''t turn up also ends it');
select is(pg_temp.times('c', 1), '', 'with no clock left');
select lives_ok($$ select pg_temp.score('c', 3, 1, 1) $$, 'a result can still be written without starting anything');

-- ---------- a team that leaves, and the tournament closing ----------

select pg_temp.act_as(1);
select set_config('test.leaver', (select x ->> 'name' from jsonb_array_elements(pg_temp.mine('c') -> 'teams') x where x ->> 'id' = (pg_temp.match('c', 2)).home_id::text), true);
select lives_ok($$ select public.withdraw_tournament_team(pg_temp.team('c', current_setting('test.leaver')), true) $$, 'a team can leave in the middle of a match');
select results_eq($$ select pg_temp.step('c', 2), pg_temp.times('c', 2), (pg_temp.match('c', 2)).no_show $$, $$ values ('over', '', 'home') $$, 'which it loses there and then');
select lives_ok($$ select public.withdraw_tournament_team(pg_temp.team('c', current_setting('test.leaver')), false) $$, 'if it comes back');
select is(pg_temp.step('c', 2), 'waiting', 'that match hasn''t started');
select pg_temp.run('c', 2, 'waiting', 'first');
select public.cancel_tournament(pg_temp.id('c'), true);
select throws_ok($$ select pg_temp.run('c', 2, 'first', 'break') $$, 'P0001', 'tournament_closed', 'nothing moves while it''s cancelled');
select public.cancel_tournament(pg_temp.id('c'), false);
select lives_ok($$ select pg_temp.run('c', 2, 'first', 'break') $$, 'and it goes on once it''s back');
select pg_temp.act_as_owner();
delete from private.tournament_helpers where tournament_id = pg_temp.id('c');
select pg_temp.act_as(4);
select throws_ok($$ select pg_temp.run('c', 2, 'break', 'second') $$, 'P0001', 'tournament_not_found', 'a referee who was taken out can''t');

-- ---------- one part, and the knockout ----------

select pg_temp.new_one('d', 'knockout', 4);
select pg_temp.draw('d', 'knockout', 20, 5, 1, 0);
select pg_temp.publish('d');
select throws_ok($$ select pg_temp.run('d', 4, 'waiting', 'first') $$, 'P0001', 'tournament_changed', 'the final can''t start before it''s known who plays');
select pg_temp.run('d', 1, 'waiting', 'first');
select throws_ok($$ select pg_temp.run('d', 1, 'first', 'break') $$, 'P0001', 'tournament_changed', 'in one part there''s no break');
select pg_temp.score('d', 1, 2, 0);
select pg_temp.score('d', 2, 2, 0);
select is(pg_temp.step('d', 4), 'waiting', 'the final is known');
select pg_temp.run('d', 4, 'waiting', 'first');
select throws_ok($$ select pg_temp.score('d', 1, 0, 2) $$, 'P0001', 'next_match_playing', 'a semi-final can''t change who plays a final that''s under way');
select throws_ok($$ select pg_temp.clear('d', 1) $$, 'P0001', 'next_match_playing', 'nor lose its result');
select lives_ok($$ select pg_temp.score('d', 1, 3, 0) $$, 'a correction that changes nobody is fine');
select is(pg_temp.step('d', 4), 'first', 'and the final goes on');
select lives_ok($$ select pg_temp.score('d', 4, 1, 0) $$, 'until its result');
select is(pg_temp.page('d') -> 'podium' ->> '1', (pg_temp.match('d', 4)).home_id::text, 'which gives the winner');

-- ---------- inside the 5aside team, and the alerts ----------

select pg_temp.time_is('2037-02-01');
select pg_temp.new_one('e', 'league', 2);
select pg_temp.draw('e', 'league', 30, 5, 2, 10);
select pg_temp.publish('e');
select pg_temp.act_as_owner();
update private.tournament_teams set accepted_at = private.clock(), accepted_by = 'Bruno', user_id = pg_temp.uid(2) where id = pg_temp.team('e', 'A1');
select pg_temp.act_as(2);
select pg_temp.keep('quintas', public.create_team('Quintas FC', 'Leiria'));
select public.link_tournament_team(pg_temp.team('e', 'A1'), pg_temp.id('quintas'));
select is((select to_char(ends_at at time zone 'Europe/Lisbon', 'HH24:MI') from public.events where team_id = pg_temp.id('quintas')), '10:40', 'the team''s game lasts as long as the match with its break');
select is((select tournament -> 'matches' -> 0 ->> 'playing' from public.tournament_games(pg_temp.id('quintas'))), 'false', 'which isn''t being played yet');
select pg_temp.time_is('2037-02-07', '09:30');
select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.match('e', 1)).id, '2037-02-07', '10:30', 1);
select cmp_ok(pg_temp.waiting('tournament_moved'), '>', 0::bigint, 'the captain will hear about a new time');
select pg_temp.run('e', 1, 'waiting', 'first');
select is(pg_temp.waiting('tournament_moved'), 0::bigint, 'but not once the match has started');
select is(pg_temp.waiting('tournament_result'), 0::bigint, 'and starting sends no alert');
select pg_temp.act_as(2);
select is((select tournament -> 'matches' -> 0 ->> 'playing' from public.tournament_games(p_event_id => (select id from public.events where team_id = pg_temp.id('quintas')))), 'true', 'the team sees that it''s being played');

select pg_temp.act_as_owner();
select * from finish();
rollback;
