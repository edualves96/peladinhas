-- Tournaments: everyone's list, with what's on, what's coming up and what has just ended
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(84);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';

-- Ana organises. Bruno and Carla are anyone else, Diogo is a referee, Eva looks at the list and Fábio is a Gestor.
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
/* A tournament between A1, B1, C1 and so on, from Saturday 7 February 2037, that everyone can see. */
create function pg_temp.new_one(p_key text, p_format text, p_teams int, p_listed boolean default true, p_show boolean default true) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(1);
  perform pg_temp.keep(p_key, public.create_tournament('Taça ' || p_key, 'Pavilhão', '', '2037-02-07', p_format, true, p_show, p_listed));
  perform public.add_tournament_teams(pg_temp.id(p_key), array(select chr(64 + n) || '1' from generate_series(1, p_teams) n));
end $$;
/* Six matches a day on one pitch, from 10:00, one every half an hour. */
create function pg_temp.draw(p_key text, p_format text, p_weekly boolean default false) returns void language sql as
  $$ select public.plan_tournament(pg_temp.id(p_key), p_format, 1, 2, 2, true, '2037-02-07', '10:00', '12:30', p_weekly, 1, 20, 5, false, p_parts => 2, p_break => 5) $$;
create function pg_temp.publish(p_key text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(6);
  perform public.activate_tournament(gen_random_uuid(), pg_temp.id(p_key), 10, 1000, '');
  perform pg_temp.act_as(1);
end $$;
/* Drawn and published. */
create function pg_temp.ready(p_key text, p_format text, p_teams int, p_weekly boolean default false, p_show boolean default true) returns void language plpgsql as $$
begin
  perform pg_temp.new_one(p_key, p_format, p_teams, true, p_show);
  perform pg_temp.draw(p_key, p_format, p_weekly);
  perform pg_temp.publish(p_key);
end $$;
/* The list, as Eva sees it. */
create function pg_temp.list() returns jsonb language plpgsql as $$
declare v_role text := current_setting('role'); v_claims text := current_setting('request.jwt.claims'); v jsonb;
begin
  perform pg_temp.act_as(5);
  v := public.tournament_list();
  perform set_config('role', v_role, true), set_config('request.jwt.claims', v_claims, true);
  return v;
end $$;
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
create function pg_temp.name_of(p_team uuid) returns text language sql security definer as $$ select name from private.tournament_teams where id = p_team $$;
create function pg_temp.card(p_key text) returns jsonb language sql as $$ select x from jsonb_array_elements(pg_temp.list()) x where x ->> 'code' = pg_temp.code(p_key) $$;
/* "now", "soon", "over", or null when it isn't on the list. */
create function pg_temp.where_is(p_key text) returns text language sql as $$ select pg_temp.card(p_key) ->> 'phase' $$;
/* The numbers of the matches on the card. */
create function pg_temp.shown(p_key text) returns text language sql as $$ select string_agg(x ->> 'number', ' ' order by (x ->> 'number')::int) from jsonb_array_elements(pg_temp.card(p_key) -> 'matches') x $$;
create function pg_temp.start(p_key text, p_number int) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin perform public.run_tournament_match(m.id, m.version, 'waiting', 'first'); end $$;
/* p_scorers: the home team's, one goal for each time the name is there. */
create function pg_temp.score(p_key text, p_number int, p_home int, p_away int, p_scorers text[] default '{}', p_home_pens int default null, p_away_pens int default null) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin
  perform public.save_tournament_result(m.id, p_home, p_away, m.version, p_home_pens, p_away_pens, p_scorers =>
    (select coalesce(jsonb_agg(jsonb_build_object('side', 'home', 'name', name, 'goals', goals)), '[]') from (select name, count(*) as goals from unnest(p_scorers) name group by name) x));
end $$;
create function pg_temp.clear(p_key text, p_number int) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin perform public.clear_tournament_result(m.id, m.version); end $$;
create function pg_temp.keys(p jsonb) returns text language sql as $$ select string_agg(k, ' ' order by k) from jsonb_object_keys(p) k $$;
/* Starts again, without any. */
create function pg_temp.clean() returns void language sql security definer as $$ delete from private.manager_log; delete from private.tournaments; select set_config('test.now', '2037-02-01 12:00+00', true); $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.time_is('2037-02-01');

-- ---------- who can call what ----------

select set_eq(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ select s || '.' || f from unnest(array['public', 'private']) s, unnest(array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) f $$,
  'the list opens nothing to logged-out visitors');
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname in ('listed_tournaments', 'tournament_card', 'tournament_list', 'list_tournament') and has_function_privilege('authenticated', p.oid, 'execute') $$,
  $$ values ('tournament_list'), ('list_tournament') $$, 'and the pieces it''s made of are closed to everyone');
select is((select count(*) from pg_proc where proname = 'create_tournament' and pronamespace = 'public'::regnamespace), 1::bigint, 'there''s only one way to create, so an app from before still finds it');
select pg_temp.visitor();
select throws_ok($$ select public.tournament_list() $$, '42501', null, 'a visitor can''t open the list');
select throws_ok($$ select public.list_tournament(gen_random_uuid(), true) $$, '42501', null, 'or put a tournament on it');
select pg_temp.act_as(5);
select is(public.tournament_list(), '[]', 'without tournaments, it''s empty');

-- ---------- being on it is the organiser's choice ----------

select pg_temp.act_as(1);
select pg_temp.keep('old', public.create_tournament(p_name => 'Taça old', p_venue => 'Pavilhão', p_address => '', p_starts_on => '2037-02-07', p_format => 'league', p_adult => true, p_show_scorers => true));
select public.add_tournament_teams(pg_temp.id('old'), array['A1', 'B1', 'C1']);
select pg_temp.publish('old');
select is(public.my_tournament(pg_temp.id('old')) -> 'listed', 'null', 'an app from before creates one without asking');
select is(pg_temp.where_is('old'), null, 'so it isn''t on the list');
select pg_temp.new_one('no', 'league', 3, false);
select pg_temp.publish('no');
select is(pg_temp.where_is('no'), null, 'nor is one whose organiser said no');
select pg_temp.new_one('a', 'league', 4);
select is(public.my_tournament(pg_temp.id('a')) -> 'listed', 'true', 'the organiser sees what they chose');
select pg_temp.draw('a', 'league');
select is(pg_temp.where_is('a'), null, 'one that isn''t published isn''t on the list either');
select pg_temp.publish('a');
select is(pg_temp.where_is('a'), 'soon', 'once it is, everyone finds it among the next ones');
select pg_temp.act_as(2);
select throws_ok($$ select public.list_tournament(pg_temp.id('a'), false) $$, 'P0001', 'tournament_not_found', 'nobody else takes it out');
select pg_temp.act_as(1);
select public.add_tournament_helper(pg_temp.id('a'), 'Diogo');
select set_config('test.helper', public.my_tournament(pg_temp.id('a')) -> 'helpers' -> 0 ->> 'code', true);
select pg_temp.act_as(4);
select public.accept_tournament_help(current_setting('test.helper'));
select throws_ok($$ select public.list_tournament(pg_temp.id('a'), false) $$, 'P0001', 'tournament_not_found', 'not even a helper');
select ok(not public.my_tournament(pg_temp.id('a')) ? 'listed', 'who isn''t asked about it');
select pg_temp.act_as(1);
select public.list_tournament(pg_temp.id('a'), false);
select is(pg_temp.where_is('a'), null, 'the organiser does');
select public.list_tournament(pg_temp.id('a'), null);
select is(public.my_tournament(pg_temp.id('a')) -> 'listed', 'false', 'and no answer is a no');
select public.list_tournament(pg_temp.id('a'), true);
select is(pg_temp.where_is('a'), 'soon', 'and puts it back');
select public.cancel_tournament(pg_temp.id('a'), true);
select is(pg_temp.where_is('a'), null, 'a cancelled one goes away');
select public.cancel_tournament(pg_temp.id('a'), false);
select is(pg_temp.where_is('a'), 'soon', 'and comes back if there''s a tournament after all');
select pg_temp.act_as(6);
select public.stop_tournament(pg_temp.id('a'), true, 'teste');
select is(pg_temp.where_is('a'), null, 'so does one that a Gestor takes off the air');
select public.stop_tournament(pg_temp.id('a'), false, '');
select is(pg_temp.where_is('a'), 'soon', 'until it''s back');

-- ---------- what a card says ----------

select is(pg_temp.keys(pg_temp.card('a')), 'best break_minutes code first_day format last_day match_minutes matches name parts phase podium scorers state team_count teams venue',
  'nothing about who organises it, who accepted an invite, or money');
select is(pg_temp.card('a') - 'code', jsonb_build_object('name', 'Taça a', 'venue', 'Pavilhão', 'format', 'league', 'state', 'live', 'phase', 'soon', 'first_day', '2037-02-07', 'last_day', '2037-02-07', 'team_count', 4,
  'match_minutes', 20, 'parts', 2, 'break_minutes', 5, 'matches', '[]'::jsonb, 'teams', '[]'::jsonb, 'podium', '{}'::jsonb, 'scorers', '[]'::jsonb, 'best', null),
  'one that''s coming up only says when, where and how');
select is(pg_temp.card('a') ->> 'code', pg_temp.page('a') ->> 'code', 'and leads to its page');

-- ---------- from coming up to being on ----------

select pg_temp.time_is('2037-02-06', '23:59');
select is(pg_temp.where_is('a'), 'soon', 'the night before, it''s still to come');
select pg_temp.time_is('2037-02-07', '00:00');
select is(pg_temp.where_is('a'), 'now', 'from midnight in Lisbon on the day of the first match, it''s on');
select is(pg_temp.shown('a'), '1 2', 'and shows the first two matches');
select pg_temp.time_is('2037-02-07', '10:00');
select pg_temp.act_as(4);
select pg_temp.start('a', 1);
select is(pg_temp.shown('a'), '1 2 3', 'then the one being played and the next two');
select is((select x from jsonb_array_elements(pg_temp.card('a') -> 'matches') x where x ->> 'number' = '1'), (select x from jsonb_array_elements(pg_temp.page('a') -> 'matches') x where x ->> 'number' = '1'),
  'a match being played says the same as on the page');
select is((select string_agg(x ->> 'name', ' ' order by x ->> 'name') from jsonb_array_elements(pg_temp.card('a') -> 'teams') x), 'A1 B1 C1 D1', 'with the names of who plays');
select is(pg_temp.keys(pg_temp.card('a') -> 'teams' -> 0), 'id name', 'and nothing else about them');
select pg_temp.time_is('2037-02-07', '10:25');
select pg_temp.score('a', 1, 3, 1, array['Rui', 'rui', 'Zé']);
select is((select x from jsonb_array_elements(pg_temp.card('a') -> 'matches') x where x ->> 'number' = '1'), (select x from jsonb_array_elements(pg_temp.page('a') -> 'matches') x where x ->> 'number' = '1'),
  'and so does a result');
select is(pg_temp.card('a') -> 'scorers', pg_temp.page('a') -> 'scorers', 'with who scored');
select is(pg_temp.card('a') -> 'best', jsonb_build_array(jsonb_build_object('team', (pg_temp.match('a', 1)).home_id, 'name', 'Rui', 'goals', 2)), 'and the best scorer: Rui and rui are the same person');
select pg_temp.score('a', 2, 1, 0, array['Tó']);
select pg_temp.score('a', 3, 1, 0, array['Quim']);
select pg_temp.score('a', 4, 1, 0, array['Nuno']);
select is(pg_temp.shown('a'), '2 3 4 5 6', 'of the results, only the last three stay');
select is((select string_agg(x ->> 'name', ' ' order by x ->> 'match') from jsonb_array_elements(pg_temp.card('a') -> 'scorers') x), 'Tó Quim Nuno', 'with their scorers and no others');
select is(pg_temp.card('a') -> 'best' -> 0 ->> 'name', 'Rui', 'but the best scorer is the whole tournament''s');
select pg_temp.act_as(1);
select public.show_tournament_scorers(pg_temp.id('a'), false);
select results_eq($$ select pg_temp.card('a') -> 'scorers', pg_temp.card('a') -> 'best' $$, $$ values ('null'::jsonb, 'null'::jsonb) $$, 'when the organiser hides the names, they''re hidden here too');
select unalike(pg_temp.list()::text, '%Rui%', 'everywhere');

-- ---------- the end ----------

select public.show_tournament_scorers(pg_temp.id('a'), true);
select pg_temp.score('a', 5, 0, 0);
select is(pg_temp.where_is('a'), 'now', 'with one match to go, it''s still on');
select pg_temp.time_is('2037-02-07', '13:00');
select pg_temp.score('a', 6, 0, 0);
select is(pg_temp.where_is('a'), 'over', 'with the last result, it''s over');
select is(pg_temp.card('a') ->> 'state', 'finished', 'with a winner');
select is(pg_temp.card('a') -> 'podium', (pg_temp.page('a') -> 'podium') - '4'::text, 'and the first three places');
select is(pg_temp.shown('a'), null, 'a league has no final');
select is(pg_temp.card('a') -> 'best' -> 0 ->> 'name', 'Rui', 'the best scorer stays');
select public.list_tournament(pg_temp.id('a'), false);
select is(pg_temp.where_is('a'), null, 'the organiser can still take it out');
select public.list_tournament(pg_temp.id('a'), true);
select pg_temp.time_is('2037-03-09', '12:59');
select is(pg_temp.where_is('a'), 'over', 'it stays for 30 days');
select pg_temp.time_is('2037-03-09', '13:00');
select is(pg_temp.where_is('a'), null, 'and then it goes');

select pg_temp.clean();
select pg_temp.ready('k', 'knockout', 4);
select pg_temp.time_is('2037-02-07');
select pg_temp.score('k', 1, 1, 0);
select pg_temp.score('k', 2, 1, 0);
select is(pg_temp.shown('k'), '1 2 3 4', 'in the knockout, the results and what''s next');
select pg_temp.score('k', 3, 1, 0);
select pg_temp.score('k', 4, 2, 2, array['Rui', 'Zé'], 4, 3);
select is(pg_temp.where_is('k'), 'over', 'it ends with the last of the two: the final and the third place');
select is((select string_agg(x ->> 'stage' || ' ' || (x ->> 'round') || ' ' || (x ->> 'home_pens'), ',') from jsonb_array_elements(pg_temp.card('k') -> 'matches') x), 'knockout 2 4', 'and shows the final, with the penalties');
select is(pg_temp.keys(pg_temp.card('k') -> 'podium'), '1 2 3', 'and the first three');
select is(jsonb_array_length(pg_temp.card('k') -> 'teams'), 3, 'by name');
select is((select string_agg(x ->> 'name', ' ') from jsonb_array_elements(pg_temp.card('k') -> 'best') x), 'Rui Zé', 'two people level are both the best scorers');

-- Level at the top of a league: nobody won, but there's nothing left to play.
select pg_temp.clean();
select pg_temp.ready('l', 'league', 3);
select pg_temp.time_is('2037-02-07');
select pg_temp.score('l', n, 0, 0) from generate_series(1, 3) n;
select is(pg_temp.where_is('l'), 'over', 'a league that ends level at the top is over');
select results_eq($$ select pg_temp.card('l') ->> 'state', pg_temp.card('l') -> 'podium' $$, $$ values ('live', '{}'::jsonb) $$, 'without a winner');
select pg_temp.time_is('2037-03-10');
select is(pg_temp.where_is('l'), null, 'it also goes after 30 days');
select pg_temp.time_is('2037-02-08');
select pg_temp.clear('l', 3);
select is(pg_temp.where_is('l'), 'now', 'a result taken back puts it on again');

-- ---------- what doesn't count as having begun ----------

select pg_temp.clean();
select pg_temp.ready('w', 'league', 4);
select public.withdraw_tournament_team(pg_temp.team('w', 'A1'), true);
select is((select count(*) from jsonb_array_elements(pg_temp.page('w') -> 'matches') x where x ->> 'home_goals' is not null), 3::bigint, 'a team leaves before the first day, and loses its three matches');
select is(pg_temp.where_is('w'), 'soon', 'the tournament is still to come');
select pg_temp.time_is('2037-02-07', '09:00');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.card('w') -> 'matches') x where x ->> 'home_goals' is not null), 'and those 3–0 aren''t shown as results');
select is(jsonb_array_length(pg_temp.card('w') -> 'matches'), 2, 'only the next two matches');

-- One that starts early.
select pg_temp.clean();
select pg_temp.ready('e', 'league', 3);
select pg_temp.time_is('2037-02-07');
select public.move_tournament_match((pg_temp.match('e', n)).id, '2037-02-10', '10:00', n) from generate_series(1, 3) n;
select is(pg_temp.where_is('e'), 'soon', 'it goes by the day of the first match, not by the first day that was chosen');
select is(pg_temp.card('e') ->> 'first_day', '2037-02-10', 'which is what the card says');
select pg_temp.start('e', 1);
select is(pg_temp.where_is('e'), 'now', 'a match that starts before its day puts it on');

-- ---------- without news ----------

select pg_temp.clean();
select pg_temp.ready('g', 'league', 4, true);
select pg_temp.time_is('2037-02-07');
select pg_temp.score('g', 1, 1, 0);
select pg_temp.time_is('2037-02-11');
select is(pg_temp.where_is('g'), 'now', 'with a round a week, it''s on between them');
select is(pg_temp.card('g') ->> 'last_day', '2037-02-21', 'until the third Saturday');
select pg_temp.time_is('2037-02-28', '23:59');
select is(pg_temp.where_is('g'), 'now', 'one that was left halfway stays for a week');
select pg_temp.time_is('2037-03-01', '00:00');
select is(pg_temp.where_is('g'), null, 'and then it goes');
select pg_temp.score('g', 2, 1, 0);
select is(pg_temp.where_is('g'), 'now', 'a late result brings it back');
select pg_temp.time_is('2037-03-09');
select is(pg_temp.where_is('g'), null, 'for another week');

select pg_temp.clean();
select pg_temp.new_one('n', 'league', 3);
select pg_temp.publish('n');
select is(pg_temp.where_is('n'), 'soon', 'one without matches yet is still to come');
select is(pg_temp.card('n') ->> 'first_day', '2037-02-07', 'on the first day that was chosen');
select pg_temp.time_is('2037-02-07', '23:00');
select is(pg_temp.where_is('n'), 'soon', 'also on that day');
select pg_temp.time_is('2037-02-08');
select is(pg_temp.where_is('n'), null, 'after it, there''s nothing to show');

-- ---------- who's the best scorer ----------

select pg_temp.clean();
select pg_temp.ready('s', 'league', 3);
select pg_temp.time_is('2037-02-07');
select pg_temp.score('s', 1, 4, 0, array['Rui', 'Zé', 'Tó', 'Quim']);
select is(pg_temp.card('s') -> 'best', 'null', 'four people with one goal each are too many to name');
select is(jsonb_array_length(pg_temp.card('s') -> 'scorers'), 4, 'they still show in their match');
select pg_temp.clean();
select pg_temp.ready('h', 'league', 3, p_show => false);
select pg_temp.time_is('2037-02-07');
select pg_temp.score('h', 1, 1, 0, array['Rui']);
select results_eq($$ select pg_temp.card('h') -> 'scorers', pg_temp.card('h') -> 'best' $$, $$ values ('null'::jsonb, 'null'::jsonb) $$, 'names that start hidden never get here');

-- ---------- the order ----------

select pg_temp.clean();
select pg_temp.ready('x', 'league', 3);
select pg_temp.ready('y', 'league', 3);
select pg_temp.ready('z', 'league', 3);
create function pg_temp.names(p_phase text) returns text language sql as $$ select string_agg(x ->> 'name', ', ' order by n) from jsonb_array_elements(pg_temp.list()) with ordinality l (x, n) where x ->> 'phase' = p_phase $$;
select public.move_tournament_match((pg_temp.match('y', n)).id, '2037-02-08', '10:00', n) from generate_series(1, 3) n;
select public.move_tournament_match((pg_temp.match('x', n)).id, '2037-02-09', '10:00', n) from generate_series(1, 3) n;
select is(pg_temp.names('soon'), 'Taça z, Taça y, Taça x', 'the ones to come, by day');
select pg_temp.time_is('2037-02-09', '10:00');
select pg_temp.score('z', 1, 1, 0);
select pg_temp.time_is('2037-02-09', '10:30');
select pg_temp.score('y', 1, 1, 0);
select is(pg_temp.names('now'), 'Taça y, Taça z, Taça x', 'the ones that are on, by the latest result');
select pg_temp.start('x', 1);
select is(pg_temp.names('now'), 'Taça x, Taça y, Taça z', 'and first of all, the ones with a match being played');
select pg_temp.score('z', n, 1, 0) from generate_series(1, 3) n;
select pg_temp.time_is('2037-02-09', '11:00');
select pg_temp.score('y', n, 1, 0) from generate_series(1, 3) n;
select is(pg_temp.names('over'), 'Taça y, Taça z', 'the ones that ended, the latest first');

-- The organiser deletes their account.
select pg_temp.act_as_owner();
delete from auth.users where id = pg_temp.uid(1);
select is(pg_temp.list(), '[]', 'without an organiser, nobody could take it out, so it goes');

select * from finish();
rollback;
