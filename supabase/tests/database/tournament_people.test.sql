-- Tournaments, part 2: helpers who write results, who scored and who sees it, and the alerts
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(202);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';

-- Ana organises. Bruno and Carla are captains, Diogo is the referee, Eva is anyone else and Fábio a Gestor. Gil has a login and no profile.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 7) n;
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
/* A league or a knockout between A1, B1, C1 and so on, from Saturday 7 February 2037 at 10:00, on 2 pitches. */
create function pg_temp.new_one(p_key text, p_format text, p_teams int, p_show boolean default true) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(1);
  perform pg_temp.keep(p_key, public.create_tournament('Taça ' || p_key, 'Pavilhão', '', '2037-02-07', p_format, true, p_show));
  perform public.add_tournament_teams(pg_temp.id(p_key), array(select chr(64 + n) || '1' from generate_series(1, p_teams) n));
end $$;
create function pg_temp.draw(p_key text, p_format text, p_shuffle boolean default false, p_first time default '10:00') returns void language sql as
  $$ select public.plan_tournament(pg_temp.id(p_key), p_format, 1, 2, 2, true, '2037-02-07', p_first, '19:00', false, 2, 30, 5, p_shuffle) $$;
create function pg_temp.publish(p_key text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(6);
  perform public.activate_tournament(gen_random_uuid(), pg_temp.id(p_key), 10, 1000, '');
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
create function pg_temp.invite(p_key text, p_name text) returns text language sql security definer as $$ select code from private.tournament_teams where tournament_id = pg_temp.id(p_key) and name = p_name $$;
create function pg_temp.helper(p_key text, p_name text) returns private.tournament_helpers language sql security definer as $$ select * from private.tournament_helpers where tournament_id = pg_temp.id(p_key) and name = p_name $$;
create function pg_temp.match(p_key text, p_number int) returns private.tournament_matches language sql security definer as $$ select * from private.tournament_matches where tournament_id = pg_temp.id(p_key) and number = p_number $$;
create function pg_temp.between(p_key text, p_one text, p_other text) returns private.tournament_matches language sql security definer as
  $$ select * from private.tournament_matches where tournament_id = pg_temp.id(p_key) and home_id in (pg_temp.team(p_key, p_one), pg_temp.team(p_key, p_other)) and away_id in (pg_temp.team(p_key, p_one), pg_temp.team(p_key, p_other)) limit 1 $$;
/* The score from the first team's side, with its scorers ("Rui 2, Zé 1") and the other's. */
create function pg_temp.scorers(p_side text, p_text text) returns jsonb language sql as
  $$ select coalesce(jsonb_agg(jsonb_build_object('side', p_side, 'name', regexp_replace(x, ' \d+$', ''), 'goals', (regexp_match(x, '(\d+)$'))[1]::int)), '[]') from unnest(string_to_array(nullif(p_text, ''), ', ')) x $$;
create function pg_temp.score(p_key text, p_one text, p_goals int, p_other text, p_against int, p_ours text default '', p_theirs text default '') returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.between(p_key, p_one, p_other);
begin
  if m.home_id = pg_temp.team(p_key, p_one) then
    perform public.save_tournament_result(m.id, p_goals, p_against, m.version, p_scorers => pg_temp.scorers('home', p_ours) || pg_temp.scorers('away', p_theirs));
  else
    perform public.save_tournament_result(m.id, p_against, p_goals, m.version, p_scorers => pg_temp.scorers('away', p_ours) || pg_temp.scorers('home', p_theirs));
  end if;
end $$;
/* As an app from before part 2 saves it. */
create function pg_temp.old_score(p_key text, p_one text, p_goals int, p_other text, p_against int) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.between(p_key, p_one, p_other);
begin
  if m.home_id = pg_temp.team(p_key, p_one) then perform public.save_tournament_result(p_match_id => m.id, p_home => p_goals, p_away => p_against, p_version => m.version);
  else perform public.save_tournament_result(p_match_id => m.id, p_home => p_against, p_away => p_goals, p_version => m.version); end if;
end $$;
create function pg_temp.clear(p_key text, p_one text, p_other text) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.between(p_key, p_one, p_other);
begin perform public.clear_tournament_result(m.id, m.version); end $$;
/* "A1 Rui 2, B1 Zé 1" */
create function pg_temp.written(p_key text) returns text language sql security definer as
  $$ select string_agg(x.name || ' ' || s.name || ' ' || s.goals, ', ' order by m.number, x.name, s.name) from private.tournament_scorers s join private.tournament_teams x on x.id = s.team_id join private.tournament_matches m on m.id = s.match_id
     where x.tournament_id = pg_temp.id(p_key) $$;
create function pg_temp.names_in(p_page jsonb) returns text language sql as $$ select string_agg(x ->> 'name', ', ' order by x ->> 'name') from jsonb_array_elements(nullif(p_page -> 'scorers', 'null')) x $$;
/* Alerts that are still to go out, and the ones that went: "Bruno tournament_result". */
create function pg_temp.waiting(p_type text default 'tournament_%') returns text language sql security definer as
  $$ select string_agg(p.display_name || ' ' || n.type, ', ' order by p.display_name, n.type) from public.notifications n join private.notification_queue q on q.notification_id = n.id join public.profiles p on p.id = n.user_id
     where n.type like p_type and q.done_at is null $$;
create function pg_temp.alert(n int, p_type text) returns jsonb language sql security definer as
  $$ select payload from public.notifications where user_id = pg_temp.uid(n) and type = p_type order by created_at desc, id limit 1 $$;
/* What the sender picks up now, "Bruno tournament_result by push". It's marked as delivered. */
create function pg_temp.sent() returns text language plpgsql security definer as $$
declare v jsonb := private.claim_notifications(private.secret('notifications_key')) -> 'items';
begin
  perform private.finish_notifications(private.secret('notifications_key'),
    (select coalesce(jsonb_agg(jsonb_build_object('id', i ->> 'id', 'outcome', case when i ->> 'email' is null then 'push' else 'email' end)), '[]') from jsonb_array_elements(v) i));
  return (select string_agg(format('%s %s by %s', p.display_name, n.type, case when i ->> 'email' is null then 'push' else 'email' end), ', ' order by p.display_name, n.type)
    from jsonb_array_elements(v) i join public.notifications n on n.id = (i ->> 'id')::uuid join public.profiles p on p.id = n.user_id);
end $$;
create function pg_temp.forget_alerts() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.clean() returns void language sql security definer as $$ delete from private.manager_log; delete from private.tournaments; delete from public.notifications $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.time_is('2037-02-01');

-- ---------- who can call what ----------

select set_eq(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ select s || '.' || f from unnest(array['public', 'private']) s, unnest(array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) f $$,
  'part 2 opens nothing to logged-out visitors');
select table_privs_are('private', t, r, array[]::text[], t || ' is closed to ' || r)
  from unnest(array['tournament_scorers', 'tournament_helpers']) t, unnest(array['anon', 'authenticated', 'service_role']) r;
select is((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname like 'tournament%' and c.relkind = 'r' and not c.relrowsecurity),
  0::bigint, 'every table has row security');
select is((select string_agg(p.proname, ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('save_tournament_result', 'create_tournament')),
  'create_tournament save_tournament_result', 'there''s only one of each function that got an argument, so an app from before still finds it');

-- ---------- helpers ----------

select pg_temp.new_one('a', 'league', 4);
select pg_temp.draw('a', 'league');
select lives_ok($$ select public.add_tournament_helper(pg_temp.id('a'), E'  Rui \t (árbitro) ') $$, 'the organiser adds a helper');
select is(pg_temp.mine('a') -> 'helpers' -> 0 ->> 'name', 'Rui (árbitro)', 'with the name they wrote');
select is(pg_temp.mine('a') -> 'helpers' -> 0 ->> 'code', (pg_temp.helper('a', 'Rui (árbitro)')).code, 'and a link to send');
select throws_ok($$ select public.add_tournament_helper(pg_temp.id('a'), ' x ') $$, '23514', 'bad_name', 'the name needs 2 letters');
select throws_ok($$ select public.add_tournament_helper(pg_temp.id('a'), null) $$, '23514', 'bad_name', 'and there has to be one');
select throws_ok($$ select public.add_tournament_helper(pg_temp.id('a'), repeat('x', 41)) $$, '23514', 'bad_name', 'of up to 40');
select pg_temp.act_as(4);
select throws_ok($$ select public.add_tournament_helper(pg_temp.id('a'), 'Diogo') $$, 'P0001', 'tournament_not_found', 'nobody else can add one');

select pg_temp.act_as(1);
select ok((select (x ->> 'mine')::boolean and not (x ->> 'joined')::boolean from public.tournament_helper_invite((pg_temp.helper('a', 'Rui (árbitro)')).code) x), 'the organiser can try the link');
select is(public.accept_tournament_help((pg_temp.helper('a', 'Rui (árbitro)')).code), pg_temp.id('a'), 'and accepting it');
select is((pg_temp.helper('a', 'Rui (árbitro)')).user_id, null, 'doesn''t use it up');
select pg_temp.visitor();
select throws_ok($$ select public.tournament_helper_invite('ABCDEFGHJKLM') $$, '42501', null, 'without an account, the link shows nothing');
select pg_temp.act_as(7);
select throws_ok($$ select public.accept_tournament_help((pg_temp.helper('a', 'Rui (árbitro)')).code) $$, 'P0001', 'no_profile', 'a login needs a profile first');
select pg_temp.act_as(4);
select is(public.tournament_helper_invite('ABCDEFGHJKLM'), null, 'a code that doesn''t exist');
select throws_ok($$ select public.accept_tournament_help('ABCDEFGHJKLM') $$, 'P0001', 'helper_invite_not_found', 'can''t be accepted');
select is((select format('%s|%s|%s|%s|%s', x ->> 'tournament', x ->> 'organiser', x ->> 'state', x ->> 'mine', x ->> 'joined') from public.tournament_helper_invite(lower((pg_temp.helper('a', 'Rui (árbitro)')).code)) x),
  'Taça a|Ana|draft|false|false', 'the referee sees what it''s for');
select is(public.accept_tournament_help(lower((pg_temp.helper('a', 'Rui (árbitro)')).code)), pg_temp.id('a'), 'and accepts');
select is((pg_temp.helper('a', 'Rui (árbitro)')).user_id, pg_temp.uid(4), 'with their account');
select lives_ok($$ select public.accept_tournament_help((pg_temp.helper('a', 'Rui (árbitro)')).code) $$, 'accepting again changes nothing');
select ok((public.tournament_helper_invite((pg_temp.helper('a', 'Rui (árbitro)')).code) ->> 'joined')::boolean, 'and the link says so');
select pg_temp.act_as(5);
select is(public.tournament_helper_invite((pg_temp.helper('a', 'Rui (árbitro)')).code), null, 'the link is used, so it''s gone for everyone else');
select throws_ok($$ select public.accept_tournament_help((pg_temp.helper('a', 'Rui (árbitro)')).code) $$, 'P0001', 'helper_invite_not_found', 'who can''t accept it either');
select pg_temp.act_as(1);
select is((select format('%s|%s', x ->> 'account', x ->> 'code') from jsonb_array_elements(pg_temp.mine('a') -> 'helpers') x), 'Diogo|', 'the organiser sees who accepted, and the link is gone');

-- Before it's published, a helper has nothing to open.
select pg_temp.act_as(4);
select is((select format('%s|%s|%s|%s', x ->> 'helper', x ->> 'mine', x ->> 'state', x ->> 'code') from jsonb_array_elements(public.my_tournaments()) x), 'true|false|draft|', 'the referee has it in the list');
select throws_ok($$ select pg_temp.mine('a') $$, 'P0001', 'tournament_not_found', 'but nothing to open until it''s published');
select throws_ok($$ select pg_temp.score('a', 'A1', 1, 'B1', 0) $$, 'P0001', 'tournament_not_published', 'or to write');
select pg_temp.publish('a');
select pg_temp.act_as(4);
select is((select format('%s|%s|%s|%s|%s|%s|%s', x ->> 'role', x -> 'invites', x -> 'helpers', x -> 'written', x -> 'request', x -> 'level', x ->> 'places') from pg_temp.mine('a') x), 'helper|{}|[]|{}|null|[]|4',
  'once it is, there''s nothing about invites, other helpers or money');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.mine('a')) k), (select array_agg(k order by k) from (select pg_temp.act_as(1)) z, jsonb_object_keys(pg_temp.mine('a') - '{entry_cents,paid,listed}'::text[]) k), 'the same fields as the organiser''s, except who paid them and whether it''s on everyone''s list, so the same screens work');
select pg_temp.act_as(4);
select ok(position((pg_temp.invite('a', 'A1')) in pg_temp.mine('a')::text) = 0, 'and no invite anywhere');

-- What a helper can do is write results. Every other way to change a tournament refuses them.
select lives_ok($$ select pg_temp.score('a', 'A1', 2, 'B1', 1) $$, 'the referee writes a result');
select lives_ok($$ select pg_temp.score('a', 'A1', 2, 'B1', 2) $$, 'and corrects it');
select throws_ok(c, 'P0001', 'tournament_not_found', 'a helper can''t: ' || c) from unnest(array[
  $$ select public.update_tournament(pg_temp.id('a'), 'Outra', 'Outro', '', '2037-02-07') $$,
  $$ select pg_temp.draw('a', 'league') $$,
  $$ select public.swap_tournament_teams(pg_temp.id('a'), pg_temp.team('a', 'A1'), pg_temp.team('a', 'B1')) $$,
  $$ select public.move_tournament_match((pg_temp.match('a', 6)).id, '2037-02-08', '10:00', 1) $$,
  $$ select public.set_tournament_prizes(pg_temp.id('a'), array['Taça']) $$,
  $$ select public.add_tournament_teams(pg_temp.id('a'), array['E1']) $$,
  $$ select public.rename_tournament_team(pg_temp.team('a', 'A1'), 'Outra') $$,
  $$ select public.remove_tournament_team(pg_temp.team('a', 'A1')) $$,
  $$ select public.confirm_tournament_team(pg_temp.team('a', 'A1'), true) $$,
  $$ select public.renew_tournament_invite(pg_temp.team('a', 'A1')) $$,
  $$ select public.withdraw_tournament_team(pg_temp.team('a', 'A1'), true) $$,
  $$ select public.order_level_teams(pg_temp.id('a'), array[pg_temp.team('a', 'A1'), pg_temp.team('a', 'B1')]) $$,
  $$ select public.request_tournament(pg_temp.id('a'), 12, true) $$,
  $$ select public.cancel_tournament(pg_temp.id('a'), true) $$,
  $$ select public.delete_tournament(pg_temp.id('a')) $$,
  $$ select public.add_tournament_helper(pg_temp.id('a'), 'Outro') $$,
  $$ select public.remove_tournament_helper((pg_temp.helper('a', 'Rui (árbitro)')).id) $$,
  $$ select public.show_tournament_scorers(pg_temp.id('a'), false) $$,
  $$ select public.rename_tournament_scorer(pg_temp.team('a', 'A1'), 'Rui', 'Outro') $$]) c;
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.score('a', 'C1', 1, 'D1', 0) $$, 'P0001', 'tournament_not_found', 'and someone who isn''t one can''t write results');
select pg_temp.act_as(1);
select is((select string_agg(v, ',') from jsonb_each_text(pg_temp.mine('a') -> 'written') x (k, v)), 'Diogo', 'the organiser sees who wrote it');
select lives_ok($$ select pg_temp.score('a', 'A1', 2, 'B1', 0) $$, 'and has the last word');
select is(pg_temp.mine('a') -> 'written', '{}', 'which is theirs now');

select lives_ok($$ select public.add_tournament_helper(pg_temp.id('a'), 'Ajuda ' || n) from generate_series(1, 9) n $$, 'up to 10 helpers');
select throws_ok($$ select public.add_tournament_helper(pg_temp.id('a'), 'Mais um') $$, 'P0001', 'too_many_helpers', 'and no more');
select pg_temp.act_as(4);
select lives_ok($$ select public.accept_tournament_help((pg_temp.helper('a', 'Ajuda 1')).code) $$, 'someone who already helps');
select is((pg_temp.helper('a', 'Ajuda 1')).user_id, null, 'doesn''t use another link');
select pg_temp.act_as(5);
select public.accept_tournament_help((pg_temp.helper('a', 'Ajuda 1')).code);
select lives_ok($$ select pg_temp.score('a', 'C1', 1, 'D1', 1) $$, 'a second helper writes too');
select lives_ok($$ select public.leave_tournament_help(pg_temp.id('a')) $$, 'and can stop helping');
select throws_ok($$ select pg_temp.score('a', 'C1', 1, 'D1', 0) $$, 'P0001', 'tournament_not_found', 'which ends it');
select pg_temp.act_as(1);
select lives_ok($$ select public.remove_tournament_helper((pg_temp.helper('a', 'Rui (árbitro)')).id) $$, 'the organiser sends the referee away');
select throws_ok($$ select public.remove_tournament_helper(gen_random_uuid()) $$, 'P0001', 'tournament_changed', 'only once');
select pg_temp.act_as(4);
select throws_ok($$ select pg_temp.mine('a') $$, 'P0001', 'tournament_not_found', 'who sees nothing any more');
select throws_ok($$ select pg_temp.score('a', 'A1', 5, 'B1', 0) $$, 'P0001', 'tournament_not_found', 'and writes nothing');
select is(((pg_temp.between('a', 'A1', 'B1')).home_goals + (pg_temp.between('a', 'A1', 'B1')).away_goals)::int, 2, 'the results stay');

-- ---------- who scored ----------

select pg_temp.act_as(1);
select is(pg_temp.page('a') -> 'scorers', '[]', 'nobody wrote a scorer yet');
select lives_ok($$ select pg_temp.score('a', 'A1', 3, 'B1', 1, 'Rui 2', E'  Zé   Manel  1') $$, 'a result with who scored');
select is(pg_temp.written('a'), 'A1 Rui 2, B1 Zé Manel 1', 'one goal of A1 has nobody');
select is((select string_agg(format('%s %s %s', x ->> 'name', x ->> 'goals', x ->> 'match'), ', ' order by x ->> 'name') from jsonb_array_elements(pg_temp.page('a') -> 'scorers') x),
  format('Rui 2 %1$s, Zé Manel 1 %1$s', (pg_temp.between('a', 'A1', 'B1')).number), 'the page says who, in which match');
select is((select x ->> 'side' from jsonb_array_elements(pg_temp.page('a') -> 'scorers') x where x ->> 'name' = 'Rui'),
  case when (pg_temp.between('a', 'A1', 'B1')).home_id = pg_temp.team('a', 'A1') then 'home' else 'away' end, 'and for which side');
select throws_ok($$ select pg_temp.score('a', 'A1', 3, 'B1', 1, 'Rui 2, Tó 2') $$, '23514', 'scorers_over_score', 'more goals than the team has');
select throws_ok($$ select pg_temp.score('a', 'A1', 3, 'B1', 1, '', 'Zé 2') $$, '23514', 'scorers_over_score', 'counting each side by itself');
select is(pg_temp.written('a'), 'A1 Rui 2, B1 Zé Manel 1', 'changes nothing');
select lives_ok($$ select pg_temp.score('a', 'A1', 3, 'B1', 1, 'Rui 1, rui 1, 7 1') $$, 'the same name twice is one person, and a number is a name');
select is(pg_temp.written('a'), 'A1 7 1, A1 Rui 2', 'and the list replaces the one before');
select throws_ok(format($$ select public.save_tournament_result((pg_temp.between('a', 'A1', 'B1')).id, 9, 9, (pg_temp.between('a', 'A1', 'B1')).version, p_scorers => %L) $$, s), '23514', 'bad_result', 'not a list of scorers: ' || s)
  from unnest(array['{}', '[{"side": "home", "name": " ", "goals": 1}]', '[{"side": "home", "goals": 1}]', '[{"side": "left", "name": "Rui", "goals": 1}]', '[{"name": "Rui", "goals": 1}]',
    '[{"side": "home", "name": "Rui", "goals": 0}]', '[{"side": "home", "name": "Rui"}]', format('[{"side": "home", "name": "%s", "goals": 1}]', repeat('x', 41))]) s;

-- An app from before part 2 doesn't send scorers.
select lives_ok($$ select pg_temp.old_score('a', 'A1', 4, 'B1', 0) $$, 'an app from before part 2 corrects the score');
select is(pg_temp.written('a'), 'A1 7 1, A1 Rui 2', 'and the scorers stay');
select lives_ok($$ select pg_temp.old_score('a', 'A1', 2, 'B1', 0) $$, 'unless there aren''t that many goals any more');
select is(pg_temp.written('a'), null, 'and then they go');
select pg_temp.score('a', 'A1', 2, 'B1', 0, 'Rui 2');
select pg_temp.clear('a', 'A1', 'B1');
select is(pg_temp.written('a'), null, 'clearing the result clears its scorers');
select pg_temp.score('a', 'A1', 2, 'B1', 0, 'Rui 2');
select public.save_tournament_result((pg_temp.between('a', 'A1', 'B1')).id, null, null, (pg_temp.between('a', 'A1', 'B1')).version, p_no_show => 'home', p_scorers => '[{"side": "away", "name": "Rui", "goals": 1}]');
select is(pg_temp.written('a'), null, 'nobody scores when a team doesn''t turn up');

-- Correcting a name, everywhere at once.
select pg_temp.score('a', 'A1', 3, 'B1', 0, 'Rui 2, Ruy 1');
select pg_temp.score('a', 'A1', 1, 'C1', 1, 'Ruy 1', 'Ruy 1');
select pg_temp.keep('version', md5((pg_temp.between('a', 'A1', 'C1')).version::text)::uuid);
select lives_ok($$ select public.rename_tournament_scorer(pg_temp.team('a', 'A1'), 'RUY', ' Rui ') $$, 'the organiser corrects a name');
select is(pg_temp.written('a'), (select string_agg(x, ', ' order by n, x) from (values ((pg_temp.between('a', 'A1', 'B1')).number, 'A1 Rui 3'), ((pg_temp.between('a', 'A1', 'C1')).number, 'A1 Rui 1'), ((pg_temp.between('a', 'A1', 'C1')).number, 'C1 Ruy 1')) v (n, x)),
  'in every match of that team, joining the two');
select isnt(md5((pg_temp.between('a', 'A1', 'C1')).version::text)::uuid, pg_temp.id('version'), 'and whoever had one of those matches open finds out');
select lives_ok($$ select public.rename_tournament_scorer(pg_temp.team('a', 'A1'), 'Rui', 'RUI') $$, 'also just the capitals');
select is((select count(*) from jsonb_array_elements(pg_temp.page('a') -> 'scorers') x where x ->> 'name' = 'RUI'), 2::bigint, 'in both');
select throws_ok($$ select public.rename_tournament_scorer(pg_temp.team('a', 'A1'), 'Ninguém', 'Rui') $$, 'P0001', 'tournament_changed', 'a name that isn''t there');
select throws_ok($$ select public.rename_tournament_scorer(pg_temp.team('a', 'A1'), 'Rui', repeat('x', 41)) $$, '23514', 'too_long', 'or a new one that''s too long');
select set_config('test.version', (pg_temp.between('a', 'A1', 'C1')).version::text, true), set_config('test.revision', pg_temp.page('a') ->> 'revision', true);
select lives_ok($$ select public.rename_tournament_scorer(pg_temp.team('a', 'C1'), 'Ruy', '') $$, 'taking a name out');
select is(pg_temp.names_in(pg_temp.page('a')), 'RUI, RUI', 'leaves nothing of it');
select is(pg_temp.names_in(public.tournament_page(pg_temp.code('a'), current_setting('test.revision')::int)), 'RUI, RUI', 'also on a page that was already open');
select throws_ok($$ select public.save_tournament_result((pg_temp.between('a', 'A1', 'C1')).id, 1, 1, current_setting('test.version')::int, p_scorers => pg_temp.scorers('home', 'Ruy 1')) $$, 'P0001', 'tournament_changed',
  'and someone who had the match open can''t bring it back');
select is((pg_temp.between('a', 'A1', 'C1')).home_goals, 1::smallint, 'and the goal stays');

-- Hiding them.
select set_config('test.revision', pg_temp.page('a') ->> 'revision', true);
select lives_ok($$ select public.show_tournament_scorers(pg_temp.id('a'), false) $$, 'the organiser hides the names');
select is(pg_temp.page('a') -> 'scorers', 'null', 'the page says there are none to see');
select is(public.tournament_page(pg_temp.code('a'), current_setting('test.revision')::int) -> 'scorers', 'null', 'also to one that was already open');
select ok(position('RUI' in pg_temp.page('a')::text) = 0, 'and has no name in it');
select is(pg_temp.names_in(pg_temp.mine('a')), 'RUI, RUI', 'the organiser still sees them');
select is(pg_temp.mine('a') -> 'scorers_public', 'false', 'and that they''re hidden');
select public.add_tournament_helper(pg_temp.id('a'), 'Diogo');
select pg_temp.act_as(4);
select public.accept_tournament_help((pg_temp.helper('a', 'Diogo')).code);
select is(pg_temp.names_in(pg_temp.mine('a')), 'RUI, RUI', 'and so do the helpers, who write them');
select pg_temp.act_as(1);
select pg_temp.time_is('2037-09-01');
select is(pg_temp.page('a') ->> 'state', 'ended', 'months later it''s over');
select throws_ok($$ select pg_temp.score('a', 'A1', 1, 'D1', 0) $$, 'P0001', 'tournament_closed', 'and nothing can be written');
select lives_ok($$ select public.show_tournament_scorers(pg_temp.id('a'), true) $$, 'but the names can be shown');
select is(pg_temp.names_in(pg_temp.page('a')), 'RUI, RUI', 'to everyone');
select lives_ok($$ select public.rename_tournament_scorer(pg_temp.team('a', 'A1'), 'Rui', null) $$, 'or taken out');
select is(pg_temp.page('a') -> 'scorers', '[]', 'for good');
select is(pg_temp.names_in(pg_temp.mine('a')), null, 'for the organiser and the helpers too');
select lives_ok($$ select public.remove_tournament_helper((pg_temp.helper('a', 'Diogo')).id) $$, 'and a helper sent away');

-- What nobody said is hidden.
select pg_temp.act_as_owner();
select pg_temp.clean();
select pg_temp.time_is('2037-02-01');
select pg_temp.act_as(1);
select pg_temp.keep('b', public.create_tournament(p_name => 'Taça b', p_venue => 'Pavilhão', p_address => '', p_starts_on => '2037-02-07', p_format => 'league', p_adult => true));
select public.add_tournament_teams(pg_temp.id('b'), array['A1', 'B1']);
select pg_temp.draw('b', 'league');
select pg_temp.publish('b');
select pg_temp.score('b', 'A1', 1, 'B1', 0, 'Rui 1');
select is(pg_temp.mine('b') -> 'scorers_public', 'null', 'an app from before part 2 creates one without asking');
select is(pg_temp.page('b') -> 'scorers', 'null', 'and the names are hidden');
select public.show_tournament_scorers(pg_temp.id('b'), true);
select is(pg_temp.names_in(pg_temp.page('b')), 'Rui', 'until the organiser says they can be seen');
select pg_temp.act_as_owner();
update private.tournaments set organiser_id = null where id = pg_temp.id('b');
select is(pg_temp.page('b') -> 'scorers', 'null', 'without an organiser, nobody could hide them, so they are');

-- Deleting one before it's published leaves no trace of who was going to help.
select pg_temp.new_one('c', 'league', 3);
select public.add_tournament_helper(pg_temp.id('c'), 'Diogo');
select pg_temp.keep('helper', (pg_temp.helper('c', 'Diogo')).id);
select public.delete_tournament(pg_temp.id('c'));
select is((pg_temp.helper('c', 'Diogo')).id, null, 'a deleted tournament has no helpers');

-- ---------- alerts: published, drawn, moved ----------

select pg_temp.act_as_owner();
select pg_temp.clean();
insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) select pg_temp.uid(n), 'https://push.test/' || n, repeat('a', 87), repeat('a', 22) from unnest(array[1, 2, 4]) n;
select pg_temp.new_one('k', 'league', 4);
select public.add_tournament_helper(pg_temp.id('k'), 'Diogo');
select pg_temp.act_as(2);
select public.claim_tournament_team(pg_temp.invite('k', 'A1'));
select pg_temp.act_as(3);
select public.claim_tournament_team(pg_temp.invite('k', 'B1'));
select pg_temp.act_as(4);
select public.accept_tournament_help((pg_temp.helper('k', 'Diogo')).code);
select pg_temp.act_as(1);
select pg_temp.draw('k', 'league');
select is(pg_temp.waiting(), null, 'nobody hears about the draw of one that isn''t published');
select pg_temp.publish('k');
select is(pg_temp.waiting('tournament_matches'), 'Bruno tournament_matches, Carla tournament_matches, Diogo tournament_matches', 'publishing it tells the captains and the helpers that there are matches');
select is((select format('%s|%s|%s|%s', x ->> 'page', x ->> 'again', (x -> 'next' ->> 'starts_at')::timestamptz = (select min(starts_at) from unnest(array[pg_temp.between('k', 'A1', 'B1'), pg_temp.between('k', 'A1', 'C1'), pg_temp.between('k', 'A1', 'D1')]) m), x -> 'helper') from pg_temp.alert(2, 'tournament_matches') x),
  pg_temp.code('k') || '|false|t|', 'a captain, when their first one is');
select is(pg_temp.alert(4, 'tournament_matches') - array['tournament', 'tournament_id', 'starts_at'], '{"again": false, "helper": true}', 'a helper, where to write');
select ok(not exists (select 1 from unnest(array[2, 3, 4]) n where pg_temp.alert(n, 'tournament_matches') ?| array['code', 'team_id']), 'and nothing that the sender reads as a challenge or a plan');
select pg_temp.draw('k', 'league', true);
select is(pg_temp.waiting('tournament_matches'), 'Bruno tournament_matches, Carla tournament_matches, Diogo tournament_matches', 'drawing it again meanwhile makes no second alert');
select public.move_tournament_match((pg_temp.between('k', 'A1', 'B1')).id, '2037-02-07', '09:30', 1);
select is(pg_temp.waiting('tournament_moved'), null, 'neither does moving a match');
select is(pg_temp.sent(), 'Ana tournament_published by email', 'they wait, in case there''s more');
select pg_temp.time_is('2037-02-01', '12:10');
select is(pg_temp.sent(), 'Bruno tournament_matches by push, Diogo tournament_matches by push', 'and go out 10 minutes later, not by email');
select is((select format('%s %s', x -> 'next' ->> 'opponent', (x -> 'next' ->> 'starts_at')::timestamptz at time zone 'Europe/Lisbon') from pg_temp.alert(2, 'tournament_matches') x), 'B1 2037-02-07 09:30:00', 'with the time as it is now');
select is(pg_temp.waiting(), null, 'Carla has no device, so hers only shows in the bell');
select pg_temp.act_as(1);
select pg_temp.draw('k', 'league', false, '11:00');
select ok((pg_temp.alert(2, 'tournament_matches') ->> 'again')::boolean, 'the next time, it says they changed');
select pg_temp.time_is('2037-02-01', '12:30');
select is(pg_temp.sent(), 'Bruno tournament_matches by push, Diogo tournament_matches by push', 'and goes out');
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select public.swap_tournament_teams(pg_temp.id('k'), pg_temp.team('k', 'A1'), pg_temp.team('k', 'D1'));
select is(pg_temp.waiting(), 'Bruno tournament_matches, Carla tournament_matches, Diogo tournament_matches', 'so does swapping two teams');
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();

select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'C1')).id, '2037-02-08', '15:00', 2);
select is(pg_temp.waiting(), 'Bruno tournament_moved', 'moving a match tells its captains who have an account');
select pg_temp.keep('was', md5(pg_temp.alert(2, 'tournament_moved') ->> 'was_starts_at')::uuid);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'C1')).id, '2037-02-08', '16:00', 1);
select is((select format('%s %s c%s', count(*), max((payload ->> 'starts_at')::timestamptz) at time zone 'Europe/Lisbon', max(payload ->> 'pitch')) from (select pg_temp.alert(2, 'tournament_moved') as payload) x), '1 2037-02-08 16:00:00 c1', 'moving it again makes one alert, with the last time');
select is(md5(pg_temp.alert(2, 'tournament_moved') ->> 'was_starts_at')::uuid, pg_temp.id('was'), 'and the one it had before both');
select pg_temp.time_is('2037-02-01', '12:32');
select is(pg_temp.sent(), 'Bruno tournament_moved by push', 'and it goes out 2 minutes later');
select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'C1')).id, '2037-02-08', '17:00', 1);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'C1')).id, '2037-02-08', '16:00', 1);
select is(pg_temp.waiting(), null, 'back where it was, there''s nothing to say');
select public.move_tournament_match((pg_temp.between('k', 'A1', 'B1')).id, '2037-02-08', '09:00', 1);
select is(pg_temp.waiting(), 'Bruno tournament_moved, Carla tournament_moved', 'when both have an account, both hear');
select pg_temp.time_is('2037-02-01', '12:40');
select is(pg_temp.sent(), 'Bruno tournament_moved by push', 'Carla gets no email when it''s a week away');
select pg_temp.time_is('2037-02-07', '12:00');
select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'B1')).id, '2037-02-08', '09:30', 1);
select pg_temp.time_is('2037-02-07', '12:05');
select is(pg_temp.sent(), 'Bruno tournament_moved by push, Carla tournament_moved by email', 'and does when it''s the day before');
select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'B1')).id, '2037-02-08', '10:30', 1);
select public.renew_tournament_invite(pg_temp.team('k', 'B1'));
select pg_temp.time_is('2037-02-07', '12:10');
select is(pg_temp.sent(), 'Bruno tournament_moved by push', 'someone who isn''t the captain any more doesn''t hear');

-- ---------- alerts: results ----------

select pg_temp.act_as(3);
select public.claim_tournament_team(pg_temp.invite('k', 'B1'));
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.time_is('2037-02-08', '12:00');
select pg_temp.act_as(4);
select pg_temp.score('k', 'A1', 3, 'B1', 2, 'Rui 3');
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result', 'the referee writes a result, and both captains hear');
select ok(position('Rui' in pg_temp.alert(2, 'tournament_result')::text) = 0, 'without who scored, because the names may be hidden');
select is((select format('%s|%s|%s|%s', x ->> 'corrected', x ->> 'left', x ->> 'page' = pg_temp.code('k'), x -> 'next' ->> 'opponent' in ('C1', 'D1')) from pg_temp.alert(2, 'tournament_result') x), 'false|false|t|t', 'with the page and the next match');
select is((select (x ->> 'home_goals')::int + (x ->> 'away_goals')::int from pg_temp.alert(3, 'tournament_result') x), 5, 'and the score');
select is(pg_temp.sent(), 'Bruno tournament_result by push', 'right away, and never by email');
select pg_temp.act_as(4);
select pg_temp.score('k', 'A1', 3, 'B1', 2, 'Rui 2, Zé 1');
select is(pg_temp.waiting(), null, 'other scorers aren''t news');
select pg_temp.time_is('2037-02-08', '12:10');
select pg_temp.score('k', 'A1', 3, 'B1', 3);
select ok((pg_temp.alert(2, 'tournament_result') ->> 'corrected')::boolean, 'another score is a correction');
select pg_temp.score('k', 'A1', 4, 'B1', 3);
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result', 'and only the last one waits');
select pg_temp.clear('k', 'A1', 'B1');
select is(pg_temp.waiting(), null, 'a result that''s cleared before that takes its alerts along');
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.score('k', 'A1', 1, 'B1', 0) $$, 'P0001', 'tournament_not_found', 'a captain can''t write one');
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.time_is('2037-02-08', '23:30');
select pg_temp.act_as(4);
select pg_temp.score('k', 'A1', 1, 'B1', 0);
select is(pg_temp.sent(), null, 'late at night it waits');
select pg_temp.act_as(4);
select pg_temp.score('k', 'A1', 1, 'C1', 0);
select pg_temp.time_is('2037-02-09', '09:00');
select is(pg_temp.sent(), 'Bruno tournament_result by push, Bruno tournament_result by push', 'for the morning, one for each match');
select is((select x -> 'next' ->> 'opponent' from pg_temp.alert(2, 'tournament_result') x), 'D1', 'with what comes next by then');

-- A team that leaves: its opponents don't play that match, or do after all.
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.between('k', 'A1', 'D1')).id, '2037-02-10', '10:00', 1);
select public.move_tournament_match((pg_temp.between('k', 'B1', 'D1')).id, '2037-02-10', '10:00', 2);
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select public.withdraw_tournament_team(pg_temp.team('k', 'D1'), true);
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result', 'when a team leaves, its opponents hear that they won');
select ok((pg_temp.alert(2, 'tournament_result') ->> 'left')::boolean, 'and why');
select public.withdraw_tournament_team(pg_temp.team('k', 'D1'), false);
select is(pg_temp.waiting(), null, 'if it comes back before that goes out, there''s nothing to say');
select public.withdraw_tournament_team(pg_temp.team('k', 'D1'), true);
select is(pg_temp.sent(), 'Bruno tournament_result by push', 'once it went out');
select pg_temp.act_as(1);
select public.withdraw_tournament_team(pg_temp.team('k', 'D1'), false);
select is(pg_temp.waiting(), 'Bruno tournament_moved, Carla tournament_moved', 'they hear that they play after all');
select ok((pg_temp.alert(2, 'tournament_moved') ->> 'back')::boolean, 'as a match that''s back on');
select pg_temp.time_is('2037-02-09', '09:10');
select pg_temp.score('k', 'A1', 1, 'D1', 0);
select is((select format('%s|%s', x ->> 'corrected', x ->> 'left') from pg_temp.alert(2, 'tournament_result') x), 'false|false', 'and the result they play isn''t a correction');
select is(pg_temp.waiting('tournament_moved'), 'Carla tournament_moved', 'whose alert no longer waits to say it''s on');

-- ---------- alerts: every team hears about a result ----------

-- A1 is Bruno's, B1 Carla's and C1 Eva's. D1 accepted without an account. Diogo is the referee.
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.time_is('2037-02-06', '12:00');
select pg_temp.new_one('m', 'league', 6);
select pg_temp.draw('m', 'league');
select pg_temp.publish('m');
select pg_temp.act_as(n), public.accept_tournament_invite(pg_temp.invite('m', x), 'Capitão'), public.claim_tournament_team(pg_temp.invite('m', x)) from (values (2, 'A1'), (3, 'B1'), (5, 'C1')) v (n, x);
select pg_temp.visitor();
select public.accept_tournament_invite(pg_temp.invite('m', 'D1'), 'Alguém');
select pg_temp.act_as(1);
select public.add_tournament_helper(pg_temp.id('m'), 'Diogo');
select set_config('test.helps', (pg_temp.helper('m', 'Diogo')).code, true);
select pg_temp.act_as(4);
select public.accept_tournament_help(current_setting('test.helps'));
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.time_is('2037-02-09', '12:00');
select pg_temp.act_as(4);
select pg_temp.score('m', 'A1', 2, 'B1', 1);
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result, Eva tournament_result', 'a result goes to every team with an account, also the ones that didn''t play');
select is((select format('%s|%s', x ->> 'for_team' = pg_temp.team('m', 'C1')::text, x -> 'next' ->> 'opponent' is not null) from pg_temp.alert(5, 'tournament_result') x), 't|t', 'with their own next match');
select is((select count(*) from (select pg_temp.sent()) s where s.sent like '%Bruno tournament_result by push%'), 1::bigint, 'and it goes out');
select is(pg_temp.waiting(), null, 'to all of them');
select pg_temp.act_as_owner();
select is((select count(*) from public.notifications where type = 'tournament_result'), 3::bigint, 'nobody''s was dropped on the way');
select pg_temp.time_is('2037-02-09', '12:01');
select pg_temp.act_as(4);
select pg_temp.score('m', 'E1', 3, 'F1', 0);
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result, Eva tournament_result', 'also between two teams without an account');
select pg_temp.score('m', 'E1', 3, 'F1', 1);
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result, Eva tournament_result', 'corrected before it went out, only the last one waits');
select is(pg_temp.alert(5, 'tournament_result') ->> 'corrected', 'false', 'and isn''t called a correction');
select pg_temp.act_as_owner();
select pg_temp.keep('m_next', (select id from private.tournament_matches where pg_temp.team('m', 'C1') in (home_id, away_id) and home_goals is null order by starts_at, number limit 1));
update private.tournament_matches set started_at = private.clock() where id = pg_temp.id('m_next');
select pg_temp.act_as(4);
select pg_temp.score('m', 'E1', 3, 'F1', 2);
select ok(pg_temp.alert(5, 'tournament_result') -> 'next' ->> 'starts_at' is not null, 'a team that''s playing meanwhile still hears what comes next');
select pg_temp.act_as_owner();
select ok((pg_temp.alert(5, 'tournament_result') -> 'next' ->> 'starts_at')::timestamptz > (select starts_at from private.tournament_matches where id = pg_temp.id('m_next')), 'and it isn''t the match it''s playing');
update private.tournament_matches set started_at = null where id = pg_temp.id('m_next');
select pg_temp.act_as(4);
select pg_temp.clear('m', 'E1', 'F1');
select is(pg_temp.waiting(), null, 'cleared, nobody hears');
select pg_temp.time_is('2037-02-09', '12:05');
select pg_temp.score('m', 'A1', 2, 'B1', 2);
select is(pg_temp.waiting(), 'Bruno tournament_result, Carla tournament_result, Eva tournament_result', 'a correction goes to everyone who heard the first');
select is(pg_temp.alert(5, 'tournament_result') ->> 'corrected', 'true', 'and says so');
select pg_temp.act_as(1);
select public.move_tournament_match((pg_temp.between('m', 'A1', 'C1')).id, '2037-02-20', '10:00', 1);
select is(pg_temp.waiting('tournament_moved'), 'Bruno tournament_moved, Eva tournament_moved', 'a new time is still only for the two that play');
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select public.withdraw_tournament_team(pg_temp.team('m', 'B1'), true);
select is(pg_temp.waiting('tournament_result'), 'Eva tournament_result', 'a team that leaves is only news to who was still going to play it, and Bruno already had');
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select pg_temp.score('m', 'E1', 1, 'F1', 0);
select is(pg_temp.waiting(), 'Bruno tournament_result, Eva tournament_result', 'and it doesn''t get the results any more');
select public.renew_tournament_invite(pg_temp.team('m', 'C1'));
select pg_temp.time_is('2037-02-09', '12:10');
select is(pg_temp.sent(), 'Bruno tournament_result by push', 'nor does someone who isn''t the captain by the time it goes out');
select pg_temp.act_as(2);
select public.claim_tournament_team(pg_temp.invite('m', 'C1'));
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select pg_temp.score('m', 'C1', 1, 'D1', 0);
select is(pg_temp.waiting(), 'Bruno tournament_result', 'someone with two teams gets it once');
select is(pg_temp.alert(2, 'tournament_result') ->> 'for_team', pg_temp.team('m', 'C1')::text, 'about the one that played');
select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
update private.tournament_teams set user_id = pg_temp.uid(1) where id = pg_temp.team('m', 'D1');
select pg_temp.act_as(1);
select pg_temp.score('m', 'D1', 1, 'E1', 0);
select is(pg_temp.waiting(), 'Bruno tournament_result', 'whoever writes it doesn''t get their own');

-- ---------- alerts: cancelled ----------

select pg_temp.act_as_owner();
select pg_temp.forget_alerts();
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('k'), true);
select is(pg_temp.waiting(), 'Bruno tournament_cancelled, Carla tournament_cancelled, Diogo tournament_cancelled', 'cancelling it tells everyone');
select public.cancel_tournament(pg_temp.id('k'), true);
select public.cancel_tournament(pg_temp.id('k'), false);
select is(pg_temp.waiting(), null, 'changing their mind right away tells nobody');
select public.cancel_tournament(pg_temp.id('k'), true);
select is(pg_temp.sent(), 'Bruno tournament_cancelled by push, Carla tournament_cancelled by email, Diogo tournament_cancelled by push', 'without a device, this one does go by email');
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('k'), false);
select is(pg_temp.sent(), 'Bruno tournament_restored by push, Carla tournament_restored by email, Diogo tournament_restored by push', 'and so does knowing it''s on again');
select pg_temp.time_is('2037-02-09', '23:30');
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('k'), true);
select is(pg_temp.sent(), 'Bruno tournament_cancelled by push, Carla tournament_cancelled by email, Diogo tournament_cancelled by push', 'at night it doesn''t wait, if the next match is early in the morning');
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('k'), false);
select is(pg_temp.sent(), null, 'being on again waits');
select pg_temp.act_as(2);
select lives_ok($$ select public.read_tournament_notifications(pg_temp.id('k')) $$, 'opening it');
select pg_temp.act_as_owner();
select ok((select bool_and(read_at is not null) from public.notifications where user_id = pg_temp.uid(2)), 'reads all of its alerts');

select * from finish();
rollback;
