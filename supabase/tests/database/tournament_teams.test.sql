-- Tournaments, part 3: who has paid the organiser, and the tournament's games inside the 5aside teams that play
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(197);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';
update private.billing set launch_at = null;

-- Ana organises. Quintas FC: Bruno is the captain, Hugo the admin, Carla and Diogo play. Domingueiros: only Eva. Fábio is a Gestor, and Gil anyone else.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 't' || n || '@test.local' from generate_series(1, 8) n;
insert into public.profiles (id, display_name, position, created_at)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo'])[n], 'mid', '2036-01-01'
  from generate_series(1, 8) n;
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
/* The first draw is always random. As if there had been one, in one part, the teams keep the order they were written in. */
create function pg_temp.in_order(p_key text) returns void language sql security definer as $$ update private.tournaments set drawn_at = private.clock(), parts = 1, break_minutes = 0 where id = pg_temp.id(p_key) $$;
/* A league or a knockout between A1, B1, C1 and so on, from Saturday 7 February 2037 at 10:00, on 2 pitches. */
create function pg_temp.new_one(p_key text, p_format text, p_teams int, p_show boolean default true) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(1);
  perform pg_temp.keep(p_key, public.create_tournament('Taça ' || p_key, 'Pavilhão', '', '2037-02-07', p_format, true, p_show));
  perform public.add_tournament_teams(pg_temp.id(p_key), array(select chr(64 + n) || '1' from generate_series(1, p_teams) n));
  perform pg_temp.in_order(p_key);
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
/* What it says without the random ids, which now and then have any four digits in them by chance. */
create function pg_temp.words(x jsonb) returns text language sql immutable as
  $$ select regexp_replace(x::text, '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', '', 'g') $$;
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
create function pg_temp.clear(p_key text, p_one text, p_other text) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.between(p_key, p_one, p_other);
begin perform public.clear_tournament_result(m.id, m.version); end $$;
/* The 5aside teams. */
create function pg_temp.squad(p_key text, p_name text, p_admin int, p_captain int, p_others int[] default '{}') returns void language plpgsql as $$
declare v_id uuid := pg_temp.keep(p_key, gen_random_uuid());
begin
  insert into public.teams (id, name, city, admin_id, captain_id, created_at) values (v_id, p_name, 'Leiria', pg_temp.uid(p_admin), pg_temp.uid(p_captain), '2037-01-01');
  insert into public.team_members (team_id, user_id) select v_id, pg_temp.uid(n) from (select distinct unnest(p_others || p_admin || p_captain) as n) x;
end $$;
/* Someone accepts the invite with their account, and says which 5aside team it is. */
create function pg_temp.joins(p_key text, p_entry text, n int, p_team text default null) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  perform public.claim_tournament_team(pg_temp.invite(p_key, p_entry));
  if p_team is not null then
    perform public.link_tournament_team(pg_temp.team(p_key, p_entry), pg_temp.id(p_team));
  end if;
  perform pg_temp.act_as(1);
end $$;
/* A team's games, "07/02 10:00-11:40", with an x when they're cancelled. */
create function pg_temp.games(p_team text) returns text language sql security definer as $$
  select string_agg(to_char(starts_at at time zone 'Europe/Lisbon', 'DD/MM HH24:MI') || '-' || to_char(ends_at at time zone 'Europe/Lisbon', 'HH24:MI') || case status when 'cancelled' then ' x' else '' end, ', ' order by starts_at, status)
  from public.events where team_id = pg_temp.id(p_team) and tournament_day is not null $$;
create function pg_temp.game(p_team text, p_day date) returns public.events language sql security definer as
  $$ select * from public.events where team_id = pg_temp.id(p_team) and tournament_day = p_day order by status desc limit 1 $$;
create function pg_temp.venue(p_team text, p_day date) returns text language sql security definer as
  $$ select v.name || case when v.address <> '' then ' | ' || v.address else '' end from public.venues v where v.id = (pg_temp.game(p_team, p_day)).venue_id $$;
/* Who has an alert about a game that still waits to be sent: "Carla event_created 1". The number is how many games it's about. */
create function pg_temp.told() returns text language sql security definer as
  $$ select string_agg(p.display_name || ' ' || n.type || coalesce(' ' || (n.payload ->> 'games'), ''), ', ' order by p.display_name, n.type, n.created_at) from public.notifications n join private.notification_queue q on q.notification_id = n.id join public.profiles p on p.id = n.user_id
     where n.type like 'event\_%' and q.done_at is null $$;
create function pg_temp.goes_out(p_type text) returns timestamptz language sql security definer as
  $$ select min(q.send_after) from private.notification_queue q join public.notifications n on n.id = q.notification_id where n.type = p_type $$;
/* All that's waiting goes out. */
create function pg_temp.deliver() returns void language sql security definer as $$ update private.notification_queue set done_at = private.clock(), outcome = 'push' where done_at is null $$;
create function pg_temp.alert(n int, p_type text) returns jsonb language sql security definer as
  $$ select x.payload from public.notifications x left join private.notification_queue q on q.notification_id = x.id where x.user_id = pg_temp.uid(n) and x.type = p_type order by q.done_at is null desc, x.created_at desc limit 1 $$;
create function pg_temp.forget_alerts() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.info(p_team text, p_day date) returns jsonb language sql as $$ select tournament from public.tournament_games(p_event_id => (pg_temp.game(p_team, p_day)).id) $$;
/* The matches of a day as the team sees them: "10:00 B1 2-1, 10:35 C1 -". */
create function pg_temp.day_of(p_team text, p_day date) returns text language sql as $$
  select string_agg(to_char((m ->> 'starts_at')::timestamptz at time zone 'Europe/Lisbon', 'HH24:MI') || ' ' || coalesce(m ->> 'opponent', m ->> 'from') || ' ' || coalesce(m ->> 'us', '') || '-' || coalesce(m ->> 'them', ''), ', ' order by i)
  from jsonb_array_elements(pg_temp.info(p_team, p_day) -> 'matches') with ordinality x (m, i) $$;
create function pg_temp.move(p_key text, p_one text, p_other text, p_day date, p_time time, p_pitch int default 1) returns void language sql as
  $$ select public.move_tournament_match((pg_temp.between(p_key, p_one, p_other)).id, p_day, p_time, p_pitch) $$;
create function pg_temp.rename(p_key text, p_venue text, p_address text default '') returns void language sql as
  $$ select public.update_tournament(pg_temp.id(p_key), 'Taça ' || p_key, p_venue, p_address, '2037-02-07') $$;
create function pg_temp.weekly(p_key text, p_format text) returns void language sql as
  $$ select public.plan_tournament(pg_temp.id(p_key), p_format, 1, 2, 2, false, '2037-02-07', '10:00', '19:00', true, 2, 30, 5, false) $$;
create function pg_temp.answers(p_team text, p_day date, n int, p_status text default 'going') returns void language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  perform public.set_rsvp((pg_temp.game(p_team, p_day)).id, p_status, 0);
  perform pg_temp.act_as(1);
end $$;
/* What the captain sends when they save the form: the same day, time and pitch, unless the test says otherwise. */
create function pg_temp.edit(p_team text, p_day date, p_time time default null, p_venue text default null, p_min int default 7, p_cents int default 4000) returns void language plpgsql as $$
declare e public.events := pg_temp.game(p_team, p_day); v public.venues;
begin
  select * into v from public.venues where id = e.venue_id;
  perform public.update_event(e.id, p_day, coalesce(p_time, (e.starts_at at time zone 'Europe/Lisbon')::time), (extract(epoch from e.ends_at - e.starts_at) / 60)::int, coalesce(p_venue, v.name), v.address, p_min, p_cents, 12, 'one');
end $$;
/* Starts again: no tournaments and no games, with the same teams. */
create function pg_temp.clean() returns void language sql security definer as $$
  delete from private.manager_log; delete from public.expenses; delete from public.events; delete from private.tournaments; delete from public.notifications; delete from public.venues $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.time_is('2037-02-01');
select pg_temp.squad('q', 'Quintas FC', 8, 2, '{3,4}'), pg_temp.squad('d', 'Domingueiros', 5, 5);

-- ---------- who can call what ----------

select set_eq(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ select s || '.' || f from unnest(array['public', 'private']) s, unnest(array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) f $$,
  'part 3 opens nothing to logged-out visitors');
select is((select string_agg(p.proname, ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname in ('sync_tournament_games', 'sync_team_games', 'tell_tournament_games', 'tournament_venue', 'tournament_days', 'notify_changed') and has_function_privilege('authenticated', p.oid, 'execute')),
  null, 'nor does it let the app call the inner steps');

-- ---------- which 5aside team it is ----------

select pg_temp.new_one('a', 'league', 4);
select pg_temp.draw('a', 'league');
select pg_temp.joins('a', 'A1', 2);
select pg_temp.act_as(2);
select is((select x -> 'entries' -> 0 ->> 'name' from jsonb_array_elements(public.my_tournaments()) x), 'A1', 'whoever accepted has the team in their list');
select is((select x -> 'entries' -> 0 -> 'team' from jsonb_array_elements(public.my_tournaments()) x), 'null'::jsonb, 'without a 5aside team');
select throws_ok($$ select public.link_tournament_team(pg_temp.team('a', 'A1'), pg_temp.id('d')) $$, '42501', 'not_staff', 'it has to be a team they run');
select pg_temp.act_as(3);
select throws_ok($$ select public.link_tournament_team(pg_temp.team('a', 'A1'), pg_temp.id('q')) $$, 'P0001', 'tournament_not_found', 'a player who didn''t accept the invite can''t say which it is');
select pg_temp.act_as(8);
select throws_ok($$ select public.link_tournament_team(pg_temp.team('a', 'A1'), pg_temp.id('q')) $$, 'P0001', 'tournament_not_found', 'nor can the team''s admin, if someone else accepted');
select pg_temp.act_as(1);
select throws_ok($$ select public.link_tournament_team(pg_temp.team('a', 'A1'), pg_temp.id('q')) $$, 'P0001', 'tournament_not_found', 'nor the organiser');
select pg_temp.visitor();
select throws_ok($$ select public.link_tournament_team(gen_random_uuid(), gen_random_uuid()) $$, '42501', null, 'nor someone without an account');
select pg_temp.act_as(2);
select throws_ok($$ select public.link_tournament_team(null, pg_temp.id('q')) $$, 'P0001', 'tournament_not_found', 'and it has to be a team that''s in');
select lives_ok($$ select public.link_tournament_team(pg_temp.team('a', 'A1'), pg_temp.id('q')) $$, 'the captain who accepted can');
select is((select x -> 'entries' -> 0 -> 'team' ->> 'name' from jsonb_array_elements(public.my_tournaments()) x), 'Quintas FC', 'and the list says so');
select is((select x ->> 'team' from jsonb_array_elements(public.my_tournaments()) x), 'A1', 'the name in the tournament stays as it was');
select lives_ok($$ select public.link_tournament_team(pg_temp.team('a', 'A1'), pg_temp.id('q')) $$, 'saying it again changes nothing');
select is(pg_temp.games('q'), null, 'there are no games before it''s published');
select pg_temp.joins('a', 'B1', 2);
select pg_temp.act_as(2);
select throws_ok($$ select public.link_tournament_team(pg_temp.team('a', 'B1'), pg_temp.id('q')) $$, 'P0001', 'tournament_team_linked', 'the same team can''t be two in one tournament');
select pg_temp.act_as(1);
select is(pg_temp.mine('a') -> 'invites' -> pg_temp.team('a', 'A1')::text ? 'team', false, 'the organiser isn''t told which 5aside team it is');

-- ---------- published: one game for the day ----------

select pg_temp.forget_alerts();
select pg_temp.publish('a');
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'three matches on the same day are one game, from the first to the end of the last');
select is(pg_temp.games('d'), null, 'a team that isn''t in gets nothing');
select is((select format('%s|%s|%s|%s|%s', kind, min_players, cost_cents, deadline_hours, rsvp_deadline = starts_at - interval '24 hours') from pg_temp.game('q', '2037-02-07')), 'game|5|0|24|t', 'with 5 players, no price and an answer by the day before');
select is(pg_temp.venue('q', '2037-02-07'), 'Pavilhão', 'at the tournament''s pitch');
select is(pg_temp.told(), 'Carla event_created 1, Diogo event_created 1, Hugo event_created 1', 'the team hears about it, except whoever accepted the invite, who has an alert of their own');
select is((select format('%s|%s|%s|%s|%s', x ->> 'team', x ->> 'tournament', x ->> 'matches', x -> 'opponent', x ->> 'venue') from pg_temp.alert(3, 'event_created') x), 'Quintas FC|Taça a|3|null|Pavilhão', 'it says which tournament and how many matches');
select is(pg_temp.goes_out('event_created'), current_setting('test.now')::timestamptz + interval '10 minutes', 'after 10 minutes, in case the draw changes');

select pg_temp.act_as(3);
select is(pg_temp.day_of('q', '2037-02-07'), '10:00 D1 -, 10:35 C1 -, 11:10 B1 -', 'a player sees the matches of the day');
select is((select format('%s|%s|%s|%s', x ->> 'name', x ->> 'team', x ->> 'format', (x ->> 'code') is not null) from pg_temp.info('q', '2037-02-07') x), 'Taça a|A1|league|t', 'and which tournament it is');
select is(pg_temp.info('q', '2037-02-07') ? 'entry', false, 'but not whether the entry is paid');
select is((select count(*) from public.tournament_games(p_team_id => pg_temp.id('q'))), 1::bigint, 'also when asking for all of the team''s');
select is((select count(*) from public.event_matches(p_team_id => pg_temp.id('q'))), 0::bigint, 'it isn''t a match against another 5aside team');
select pg_temp.act_as(2);
select is(pg_temp.info('q', '2037-02-07') -> 'entry', jsonb_build_object('id', pg_temp.team('a', 'A1'), 'cents', null, 'paid', false), 'the captain does');
select pg_temp.act_as(8);
select ok(pg_temp.info('q', '2037-02-07') ? 'entry', 'and so does the admin');
select pg_temp.act_as(5);
select is((select count(*) from public.tournament_games(p_event_id => (pg_temp.game('q', '2037-02-07')).id)), 0::bigint, 'someone from another team sees nothing');
select pg_temp.visitor();
select throws_ok($$ select * from public.tournament_games() $$, '42501', null, 'nor does a visitor');

-- Answering, like any other game.
select lives_ok($$ select pg_temp.answers('q', '2037-02-07', 3) $$, 'a player says "Vou"');
select pg_temp.act_as_owner();
select is(private.players_going((pg_temp.game('q', '2037-02-07')).id)::int, 1, 'and it counts');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.answers('q', '2037-02-07', 5) $$, 'P0001', 'game_not_found', 'someone from another team can''t');

-- ---------- what the captain can change ----------

select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.edit('q', '2037-02-07', '11:00') $$, 'P0001', 'tournament_game', 'the time is the organiser''s');
select throws_ok($$ select pg_temp.edit('q', '2037-02-07', null, 'Outro campo') $$, 'P0001', 'tournament_game', 'and so is the pitch');
select throws_ok($$ select public.set_event_cancelled((pg_temp.game('q', '2037-02-07')).id, true) $$, 'P0001', 'tournament_game', 'and cancelling');
select lives_ok($$ select pg_temp.edit('q', '2037-02-07') $$, 'how many players, the price and the deadline are the captain''s');
select is((select format('%s|%s|%s|%s', min_players, cost_cents, deadline_hours, rsvp_deadline = starts_at - interval '12 hours') from pg_temp.game('q', '2037-02-07')), '7|4000|12|t', 'and they''re kept');
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.edit('q', '2037-02-07') $$, '42501', 'not_staff', 'a player can''t change them');

-- ---------- drawn again ----------

select pg_temp.act_as(1);
select pg_temp.keep('game', (pg_temp.game('q', '2037-02-07')).id);
select pg_temp.draw('a', 'league', p_first => '14:00');
select is(pg_temp.games('q'), '07/02 14:00-15:40', 'with other times, the game follows');
select is((pg_temp.game('q', '2037-02-07')).id, pg_temp.id('game'), 'and is the same one, with its answers');
select is((select format('%s|%s', min_players, cost_cents) from pg_temp.game('q', '2037-02-07')), '7|4000', 'and what the captain chose');
select is(pg_temp.told(), 'Carla event_created 1, Diogo event_created 1, Hugo event_created 1', 'nobody hears of a change to a game they still don''t know about');
select pg_temp.deliver();
select pg_temp.draw('a', 'league', p_first => '15:00');
select is(pg_temp.told(), 'Carla event_changed, Diogo event_changed, Hugo event_changed', 'after that, a new time is news');
select is((select format('%s|%s', x ->> 'tournament', (x ->> 'was_starts_at')::timestamptz at time zone 'Europe/Lisbon') from pg_temp.alert(3, 'event_changed') x), 'Taça a|2037-02-07 14:00:00', 'with the time it was');
select pg_temp.draw('a', 'league', p_first => '14:00');
select is(pg_temp.told(), null, 'and back to the first one, there''s nothing to say');

select pg_temp.weekly('a', 'league');
select is(pg_temp.games('q'), '07/02 10:00-10:30, 14/02 10:00-10:30, 21/02 10:00-10:30', 'a round each week is a game each week');
select is((pg_temp.game('q', '2037-02-07')).id, pg_temp.id('game'), 'the first is still the same one');
select pg_temp.act_as_owner();
select is((select string_agg(format('%s|%s|%s', min_players, cost_cents, deadline_hours), ' ' order by starts_at) from public.events where team_id = pg_temp.id('q')), '7|4000|12 7|0|12 7|0|12', 'and the new ones start out like it, without the price: an entry fee is paid only once');
select is(pg_temp.told(), 'Carla event_changed, Carla event_created 2, Diogo event_changed, Diogo event_created 2, Hugo event_changed, Hugo event_created 2', 'one alert speaks for the two new ones');
select is((select x ->> 'opponent' from pg_temp.alert(3, 'event_created') x), 'C1', 'and says who the first is against, when it''s one match');
select pg_temp.act_as(1);
select pg_temp.draw('a', 'league', p_first => '14:00');
select is(pg_temp.games('q'), '07/02 14:00-15:40', 'back to one day, the games nobody had heard of are gone');
select is(pg_temp.told(), null, 'and so are their alerts');

select pg_temp.weekly('a', 'league');
select pg_temp.deliver();
select pg_temp.answers('q', '2037-02-14', 4);
select pg_temp.draw('a', 'league', p_first => '14:00');
select is(pg_temp.games('q'), '07/02 14:00-15:40, 14/02 10:00-10:30 x, 21/02 10:00-10:30 x', 'the ones they knew about are cancelled');
select is(pg_temp.told(), 'Carla event_cancelled 2, Carla event_changed, Diogo event_cancelled 2, Diogo event_changed, Hugo event_cancelled 2, Hugo event_changed', 'and one alert says it');
select pg_temp.keep('second', (pg_temp.game('q', '2037-02-14')).id);
select pg_temp.weekly('a', 'league');
select is(pg_temp.games('q'), '07/02 10:00-10:30, 14/02 10:00-10:30, 21/02 10:00-10:30', 'when they''re back');
select is((pg_temp.game('q', '2037-02-14')).id, pg_temp.id('second'), 'they''re the same ones');
select is(pg_temp.told(), null, 'and if nobody had been told, there''s nothing to say');
select pg_temp.draw('a', 'league', p_first => '14:00'), pg_temp.deliver(), pg_temp.weekly('a', 'league');
select matches(pg_temp.told(), 'Carla event_restored 2', 'if they had, they hear that it''s on again');

-- Another first day: the games move along with it, and keep the answers.
select pg_temp.forget_alerts();
select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, false, '2037-02-08', '10:00', '19:00', true, 2, 30, 5, false);
select is(pg_temp.games('q'), '08/02 10:00-10:30, 15/02 10:00-10:30, 22/02 10:00-10:30', 'a day later');
select pg_temp.act_as_owner();
select is((select string_agg(id::text, ' ' order by starts_at) = pg_temp.id('game') || ' ' || pg_temp.id('second') || ' ' || (array_agg(id order by starts_at))[3] from public.events where team_id = pg_temp.id('q')), true, 'in the same order');
select is((select status from public.rsvps where event_id = pg_temp.id('second') and user_id = pg_temp.uid(4)), 'going', 'with the answers');
select is(pg_temp.told(), 'Carla event_changed, Diogo event_changed, Hugo event_changed', 'one alert, about the first');
select is((select x ->> 'weekly' from pg_temp.alert(3, 'event_changed') x), 'true', 'that says it''s all of them');

-- ---------- places swapped and matches moved ----------

select pg_temp.clean(), pg_temp.new_one('b', 'league', 4), pg_temp.draw('b', 'league'), pg_temp.joins('b', 'A1', 2, 'q'), pg_temp.publish('b'), pg_temp.deliver();
select public.swap_tournament_teams(pg_temp.id('b'), pg_temp.team('b', 'A1'), pg_temp.team('b', 'B1'));
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'swapping two teams keeps the day');
select pg_temp.act_as(3);
select is(pg_temp.day_of('q', '2037-02-07'), '10:00 C1 -, 10:35 D1 -, 11:10 B1 -', 'with the other team''s matches');
select pg_temp.act_as(1);
select pg_temp.deliver();
select pg_temp.move('b', 'A1', 'C1', '2037-02-07', '09:30');
select is(pg_temp.games('q'), '07/02 09:30-11:40', 'an earlier first match moves the start');
select is(pg_temp.told(), 'Carla event_changed, Diogo event_changed, Hugo event_changed', 'and the team hears, except the captain, who has the alert about the match');
select pg_temp.act_as_owner();
select ok(exists (select 1 from public.notifications where user_id = pg_temp.uid(2) and type = 'tournament_moved'), 'which is still there');
select pg_temp.act_as(1);
select pg_temp.deliver();
select pg_temp.move('b', 'A1', 'B1', '2037-02-07', '12:00');
select is(pg_temp.games('q'), '07/02 09:30-12:30', 'a later last one only moves the end');
select is(pg_temp.told(), null, 'which isn''t worth an alert');
select pg_temp.move('b', 'A1', 'B1', '2037-02-09', '20:00');
select is(pg_temp.games('q'), '07/02 09:30-11:05, 09/02 20:00-20:30', 'a match on another day is another game');
select is(pg_temp.told(), 'Carla event_created 1, Diogo event_created 1, Hugo event_created 1', 'and that is');
select pg_temp.deliver();
select pg_temp.answers('q', '2037-02-09', 3), pg_temp.keep('late', (pg_temp.game('q', '2037-02-09')).id);
select pg_temp.move('b', 'A1', 'B1', '2037-02-10', '21:00');
select is(pg_temp.games('q'), '07/02 09:30-11:05, 10/02 21:00-21:30', 'moved again');
select is((pg_temp.game('q', '2037-02-10')).id, pg_temp.id('late'), 'it''s the same game');
select is(pg_temp.told(), 'Carla event_changed, Diogo event_changed, Hugo event_changed', 'with a new day');
select pg_temp.deliver();
select pg_temp.move('b', 'A1', 'B1', '2037-02-07', '12:00');
select is(pg_temp.games('q'), '07/02 09:30-12:30, 10/02 21:00-21:30 x', 'and back on the first day, the other is cancelled');

-- ---------- the pitch ----------

select pg_temp.clean(), pg_temp.new_one('c', 'league', 4), pg_temp.draw('c', 'league');
select pg_temp.act_as_owner();
insert into public.venues (team_id, name, address) select pg_temp.id('q'), 'Pavilhão', 'Rua da equipa';
select pg_temp.act_as(1);
select pg_temp.rename('c', 'Pavilhão', 'Rua do torneio');
select pg_temp.joins('c', 'A1', 2, 'q'), pg_temp.publish('c'), pg_temp.deliver();
select is(pg_temp.venue('q', '2037-02-07'), 'Pavilhão (Taça c) | Rua do torneio', 'the team has another pitch by the same name, so this one gets the tournament''s');
select pg_temp.act_as_owner();
select is((select address from public.venues where team_id = pg_temp.id('q') and name = 'Pavilhão'), 'Rua da equipa', 'and the team''s own stays as it was');
select pg_temp.act_as(1);
select pg_temp.rename('c', 'Pavilhão', 'Rua do torneio, 5');
select is(pg_temp.venue('q', '2037-02-07'), 'Pavilhão (Taça c) | Rua do torneio, 5', 'the organiser corrects the address');
select is(pg_temp.told(), null, 'and that isn''t news');
select pg_temp.rename('c', 'Campo Novo');
select is(pg_temp.venue('q', '2037-02-07'), 'Campo Novo', 'another pitch');
select is(pg_temp.told(), 'Bruno event_changed, Carla event_changed, Diogo event_changed, Hugo event_changed', 'is, also for the captain: there''s no other alert about it');
select is((select format('%s > %s', x ->> 'was_venue', x ->> 'venue') from pg_temp.alert(2, 'event_changed') x), 'Pavilhão (Taça c) > Campo Novo', 'with the one it was');
select pg_temp.rename('c', 'Campo Novo', 'Rua Certa');
select is(pg_temp.venue('q', '2037-02-07'), 'Campo Novo | Rua Certa', 'an address that was missing is filled in');
select pg_temp.rename('c', 'Campo Novo', 'Rua Certa, 7');
select is(pg_temp.venue('q', '2037-02-07'), 'Campo Novo | Rua Certa, 7', 'and one that''s only there for the tournament can be corrected');
select lives_ok($$ select pg_temp.rename('c', repeat('Campo ', 13)) $$, 'a pitch with a name of almost 80 letters');
select is(pg_temp.venue('q', '2037-02-07'), btrim(left(repeat('Campo ', 13), 60)), 'is cut to what fits in a team');

-- ---------- cancelled, stopped ----------

select pg_temp.clean(), pg_temp.new_one('e', 'league', 4), pg_temp.draw('e', 'league'), pg_temp.joins('e', 'A1', 2, 'q'), pg_temp.publish('e'), pg_temp.deliver();
select pg_temp.answers('q', '2037-02-07', 4, 'not_going');
select public.cancel_tournament(pg_temp.id('e'), true);
select is(pg_temp.games('q'), '07/02 10:00-11:40 x', 'a tournament that''s cancelled takes its games along');
select is(pg_temp.told(), 'Carla event_cancelled 1, Hugo event_cancelled 1', 'the team hears, except who wasn''t going');
select is((select x ->> 'tournament' from pg_temp.alert(3, 'event_cancelled') x), 'Taça e', 'with the tournament''s name');
select is(pg_temp.goes_out('event_cancelled'), current_setting('test.now')::timestamptz, 'right away');
select pg_temp.act_as(2);
select throws_ok($$ select public.set_event_cancelled((pg_temp.game('q', '2037-02-07')).id, false) $$, 'P0001', 'tournament_game', 'the captain can''t bring it back alone');
select is(pg_temp.info('q', '2037-02-07') -> 'matches', '[]'::jsonb, 'and it has no matches to show');
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('e'), false);
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'the organiser can');
select is(pg_temp.told(), null, 'before anyone was told');
select pg_temp.act_as_owner();
select is((select status from public.rsvps where user_id = pg_temp.uid(4)), 'not_going', 'and the answers are still there');
select pg_temp.act_as(6);
select public.stop_tournament(pg_temp.id('e'), true, 'Teste');
select is(pg_temp.games('q'), '07/02 10:00-11:40 x', 'so does one a Gestor stops');
select is(pg_temp.told(), 'Bruno event_cancelled 1, Carla event_cancelled 1, Hugo event_cancelled 1', 'and here the captain has no other alert');
select pg_temp.deliver();
select public.stop_tournament(pg_temp.id('e'), false, 'Teste');
select is(pg_temp.told(), 'Bruno event_restored 1, Carla event_restored 1, Hugo event_restored 1', 'until it''s back');

-- ---------- teams that leave ----------

select pg_temp.act_as(1);
select pg_temp.deliver();
select public.withdraw_tournament_team(pg_temp.team('e', 'D1'), true);
select is(pg_temp.games('q'), '07/02 10:35-11:40', 'the first opponent left, so there''s nothing to play at 10:00');
select pg_temp.act_as(3);
select is(pg_temp.day_of('q', '2037-02-07'), '10:00 D1 3-0, 10:35 C1 -, 11:10 B1 -', 'and the list says how that one ended');
select pg_temp.act_as(1);
select public.withdraw_tournament_team(pg_temp.team('e', 'D1'), false);
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'until they''re back');
select is(pg_temp.told(), null, 'and nobody was told in between');
select public.withdraw_tournament_team(pg_temp.team('e', 'A1'), true);
select is(pg_temp.games('q'), '07/02 10:00-11:40 x', 'our own team leaves');
select is(pg_temp.told(), 'Carla event_cancelled 1, Hugo event_cancelled 1', 'and the players hear');
select public.withdraw_tournament_team(pg_temp.team('e', 'A1'), false);
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'and comes back');

-- Every opponent leaves, so there's nothing left to play.
select public.withdraw_tournament_team(pg_temp.team('e', x), true) from unnest(array['B1', 'C1', 'D1']) x;
select matches(pg_temp.games('q'), ' x$', 'without opponents there''s no game');

-- ---------- the teams don't fit any more, or change ----------

select pg_temp.clean(), pg_temp.new_one('f', 'league', 2), pg_temp.draw('f', 'league'), pg_temp.joins('f', 'A1', 2, 'q'), pg_temp.publish('f'), pg_temp.deliver();
select is(pg_temp.games('q'), '07/02 10:00-10:30', 'two teams, one match');
select pg_temp.keep('only', (pg_temp.game('q', '2037-02-07')).id);
select public.remove_tournament_team(pg_temp.team('f', 'B1'));
select is(pg_temp.games('q'), '07/02 10:00-10:30 x', 'with one team there''s no tournament');
select public.add_tournament_teams(pg_temp.id('f'), array['C1']);
select matches(pg_temp.games('q'), '^07/02 10:00-10:30', 'another team comes in');
select pg_temp.draw('f', 'league');
select is(pg_temp.games('q'), '07/02 10:00-10:30', 'and once it''s drawn there is');
select is((pg_temp.game('q', '2037-02-07')).id, pg_temp.id('only'), 'the same one');

select pg_temp.deliver();
select public.remove_tournament_team(pg_temp.team('f', 'A1'));
select is(pg_temp.games('q'), '07/02 10:00-10:30 x', 'our team is taken out');
select is(pg_temp.told(), 'Bruno event_cancelled 1, Carla event_cancelled 1, Diogo event_cancelled 1, Hugo event_cancelled 1', 'and everyone hears, the captain too');
select pg_temp.act_as(2);
select throws_ok($$ select public.set_event_cancelled((pg_temp.game('q', '2037-02-07')).id, false) $$, 'P0001', 'tournament_game', 'what''s left doesn''t turn into an ordinary game');
select is(pg_temp.info('q', '2037-02-07') ->> 'name', null, 'and no longer says which tournament it was');

select pg_temp.clean(), pg_temp.new_one('g', 'league', 4), pg_temp.draw('g', 'league'), pg_temp.joins('g', 'A1', 2, 'q'), pg_temp.publish('g'), pg_temp.deliver();
select public.renew_tournament_invite(pg_temp.team('g', 'A1'));
select is(pg_temp.games('q'), '07/02 10:00-11:40 x', 'with a new invite, the team is no longer ours');
select is(pg_temp.told(), 'Bruno event_cancelled 1, Carla event_cancelled 1, Diogo event_cancelled 1, Hugo event_cancelled 1', 'and everyone hears');
select pg_temp.joins('g', 'A1', 2, 'q');
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'accepting again brings the game back');

-- Taking the games out by hand.
select pg_temp.deliver();
select pg_temp.act_as(3);
select throws_ok($$ select public.link_tournament_team(pg_temp.team('g', 'A1')) $$, 'P0001', 'tournament_not_found', 'a player can''t take the games out');
select pg_temp.act_as(8);
select lives_ok($$ select public.link_tournament_team(pg_temp.team('g', 'A1')) $$, 'the team''s admin can');
select is(pg_temp.games('q'), '07/02 10:00-11:40 x', 'and they go');
select is(pg_temp.told(), 'Bruno event_cancelled 1, Carla event_cancelled 1, Diogo event_cancelled 1', 'and the others hear');
select throws_ok($$ select public.link_tournament_team(pg_temp.team('g', 'A1')) $$, 'P0001', 'tournament_not_found', 'after that, it''s with whoever accepted');
select pg_temp.act_as(2);
select lives_ok($$ select public.link_tournament_team(pg_temp.team('g', 'A1'), pg_temp.id('q')) $$, 'who can put them back');
select is(pg_temp.games('q'), '07/02 10:00-11:40', 'and it''s all as it was');

-- The 5aside team is deleted, or the account that accepted.
select pg_temp.joins('g', 'B1', 5, 'd');
select is(pg_temp.games('d'), '07/02 10:00-11:40', 'the other team has the same day');
select pg_temp.act_as_owner();
delete from public.teams where id = pg_temp.id('d');
select is((select count(*) from private.tournament_teams where tournament_id = pg_temp.id('g')), 4::bigint, 'a 5aside team that''s deleted stays in the tournament');
select pg_temp.squad('d', 'Domingueiros', 5, 5);

-- ---------- the knockout ----------

select pg_temp.clean(), pg_temp.new_one('h', 'knockout', 4);
select public.plan_tournament(pg_temp.id('h'), 'knockout', 1, 2, 2, false, '2037-02-07', '10:00', '19:00', false, 2, 30, 5, false);
select pg_temp.joins('h', 'A1', 2, 'q'), pg_temp.publish('h'), pg_temp.deliver();
select is(pg_temp.games('q'), '07/02 10:00-10:30', 'only the semi-final is known');
select pg_temp.act_as_owner();
select pg_temp.keep('foe', (select case when m.home_id = pg_temp.team('h', 'A1') then m.away_id else m.home_id end from private.tournament_matches m where m.tournament_id = pg_temp.id('h') and pg_temp.team('h', 'A1') in (m.home_id, m.away_id)));
select set_config('test.foe_name', (select name from private.tournament_teams where id = pg_temp.id('foe')), true);
select pg_temp.act_as(1);
select pg_temp.score('h', 'A1', 2, current_setting('test.foe_name'), 1);
select is(pg_temp.games('q'), '07/02 10:00-11:05', 'winning adds the final, on the same day');
select is(pg_temp.told(), null, 'which is in the captain''s alert');
select pg_temp.act_as(3);
select matches(pg_temp.day_of('q', '2037-02-07'), '^10:00 .1 2-1, 10:35 W2 -$', 'against whoever wins the other one');
select pg_temp.act_as(1);
select pg_temp.score('h', 'A1', 0, current_setting('test.foe_name'), 1);
select is(pg_temp.games('q'), '07/02 10:00-10:30', 'corrected to a defeat, there''s no final');

select pg_temp.clean(), pg_temp.new_one('i', 'knockout', 4), pg_temp.weekly('i', 'knockout'), pg_temp.joins('i', 'A1', 2, 'q'), pg_temp.publish('i'), pg_temp.deliver();
select pg_temp.time_is('2037-02-07', '10:40');
select pg_temp.score('i', 'A1', 3, current_setting('test.foe_name'), 0);
select is(pg_temp.games('q'), '07/02 10:00-10:30, 14/02 10:00-10:30', 'a final a week later is another game');
select is(pg_temp.told(), 'Carla event_created 1, Diogo event_created 1, Hugo event_created 1', 'and the team hears about it');
select pg_temp.deliver();
select pg_temp.clear('i', 'A1', current_setting('test.foe_name'));
select is(pg_temp.games('q'), '07/02 10:00-10:30, 14/02 10:00-10:30 x', 'without the result, it isn''t ours yet');
select pg_temp.score('i', 'A1', 3, current_setting('test.foe_name'), 0);
select is(pg_temp.games('q'), '07/02 10:00-10:30, 14/02 10:00-10:30', 'and with it, it is again');
select is(pg_temp.told(), null, 'without anyone hearing about it twice');

-- ---------- a day that has started ----------

select pg_temp.time_is('2037-02-01');
select pg_temp.clean(), pg_temp.new_one('j', 'league', 4), pg_temp.draw('j', 'league'), pg_temp.joins('j', 'A1', 2, 'q'), pg_temp.publish('j'), pg_temp.deliver();
select pg_temp.time_is('2037-02-07', '10:20');
select pg_temp.move('j', 'A1', 'C1', '2037-02-07', '13:00');
select is(pg_temp.games('q'), '07/02 10:00-13:30', 'once it has started, only the end moves');
select pg_temp.joins('j', 'B1', 5, 'd');
select is(pg_temp.games('d'), '07/02 10:35-11:40', 'a team that comes in halfway starts with what''s still to come');
select pg_temp.act_as(5);
select is(pg_temp.day_of('d', '2037-02-07'), '10:00 C1 -, 10:35 D1 -, 11:10 A1 -', 'and sees the whole day');
select pg_temp.act_as(2);
select public.link_tournament_team(pg_temp.team('j', 'A1'));
select is(pg_temp.games('q'), '07/02 10:00-13:30', 'taking the games out leaves the ones that started');
select public.link_tournament_team(pg_temp.team('j', 'A1'), pg_temp.id('q'));
select is(pg_temp.games('q'), '07/02 10:00-13:30', 'and nothing comes twice');
select pg_temp.act_as(1);
select pg_temp.move('j', 'A1', x, '2037-02-15', t::time) from (values ('B1', '10:00'), ('C1', '11:00'), ('D1', '12:00')) v (x, t);
select is(pg_temp.games('q'), '07/02 10:00-13:30 x, 15/02 10:00-12:30', 'when it rains, everything can go to another day');
select pg_temp.move('j', 'A1', 'D1', '2037-02-07', '10:00');
select is(pg_temp.games('q'), '07/02 10:00-10:30, 15/02 10:00-11:30', 'and what was played after all is back');

-- ---------- results in the team ----------

select pg_temp.time_is('2037-02-01');
select pg_temp.clean(), pg_temp.new_one('k', 'league', 4), pg_temp.draw('k', 'league'), pg_temp.joins('k', 'A1', 2, 'q'), pg_temp.publish('k');
select pg_temp.answers('q', '2037-02-07', 3), pg_temp.answers('q', '2037-02-07', 4), pg_temp.answers('q', '2037-02-07', 8, 'not_going');
select pg_temp.time_is('2037-02-07', '18:00');
select pg_temp.act_as(3);
select is((select format('%s|%s', x -> 'record', x -> 'matches') from public.team_results(pg_temp.id('q')) x), '{"won": 0, "lost": 0, "drawn": 0, "scored": 0, "conceded": 0}|[]', 'without results there''s nothing to write: that''s the organiser''s');
select pg_temp.act_as(1);
select pg_temp.score('k', 'A1', 4, 'D1', 2, 'Zé 3'), pg_temp.score('k', 'A1', 1, 'C1', 1);
select public.save_tournament_result(m.id, null, null, m.version, p_no_show => case when m.home_id = pg_temp.team('k', 'B1') then 'home' else 'away' end) from pg_temp.between('k', 'A1', 'B1') m;
select pg_temp.act_as(3);
select is(public.team_results(pg_temp.id('q')) -> 'record', '{"won": 2, "lost": 0, "drawn": 1, "scored": 8, "conceded": 3}'::jsonb, 'a tournament''s matches count for the team');
select is((select string_agg(format('%s %s-%s %s %s %s', x ->> 'opponent', x ->> 'us', x ->> 'them', x ->> 'state', x ->> 'tournament', coalesce(x ->> 'no_show', '')), ', ' order by i) from jsonb_array_elements(public.team_results(pg_temp.id('q')) -> 'matches') with ordinality y (x, i)),
  'B1 3-0 final Taça k them, C1 1-1 final Taça k , D1 4-2 final Taça k ', 'one by one, with the tournament''s name');
select is((select count(distinct x ->> 'match_id') from jsonb_array_elements(public.team_results(pg_temp.id('q')) -> 'matches') x), 3::bigint, 'and an id each: they share the game');
select is((select string_agg(format('%s %s %s', x ->> 'name', x ->> 'matches', x ->> 'goals'), ', ' order by x ->> 'name') from jsonb_array_elements(public.team_results(pg_temp.id('q')) -> 'players') x),
  'Carla 2 0, Diogo 2 0', 'who was going played the two that were played, and the goals stay in the tournament');
select pg_temp.act_as(1);
select public.withdraw_tournament_team(pg_temp.team('k', 'C1'), true);
select is((public.team_results(pg_temp.id('q')) -> 'record' ->> 'won')::int, 2, 'a result stays when the other team leaves later') from pg_temp.act_as(3);

-- With penalties, from our side.
select pg_temp.time_is('2037-02-01');
select pg_temp.clean(), pg_temp.new_one('l', 'knockout', 2), pg_temp.draw('l', 'knockout'), pg_temp.joins('l', 'A1', 2, 'q'), pg_temp.publish('l');
select public.save_tournament_result(m.id, 2, 2, m.version, case when m.home_id = pg_temp.team('l', 'A1') then 5 else 4 end, case when m.home_id = pg_temp.team('l', 'A1') then 4 else 5 end) from pg_temp.between('l', 'A1', 'B1') m;
select pg_temp.act_as(3);
select is((select format('%s-%s (%s-%s)', x ->> 'us', x ->> 'them', x ->> 'us_pens', x ->> 'them_pens') from jsonb_array_elements(public.team_results(pg_temp.id('q')) -> 'matches') x), '2-2 (5-4)', 'the penalties come along');
select is((select format('%s-%s (%s-%s)', x ->> 'us', x ->> 'them', x ->> 'us_pens', x ->> 'them_pens') from jsonb_array_elements(pg_temp.info('q', '2037-02-07') -> 'matches') x), '2-2 (5-4)', 'in the game too');
select is(public.team_results(pg_temp.id('q')) -> 'record' ->> 'drawn', '1', 'and in the record it''s a draw');

-- ---------- reminders and a paused team ----------

select pg_temp.act_as(1);
select pg_temp.clean(), pg_temp.new_one('m', 'league', 4), pg_temp.draw('m', 'league'), pg_temp.joins('m', 'A1', 2, 'q'), pg_temp.publish('m'), pg_temp.deliver();
select pg_temp.answers('q', '2037-02-07', 3);
select pg_temp.time_is('2037-02-05', '12:00');
select pg_temp.act_as_owner();
select private.queue_reminders();
select is((select string_agg(p.display_name || ' ' || n.type, ', ' order by p.display_name) from public.notifications n join public.profiles p on p.id = n.user_id where n.type like 'reminder%'),
  'Bruno reminder_first, Diogo reminder_first, Hugo reminder_first', 'one reminder for the day, however many matches it has');

insert into private.team_billing (team_id, testing) values (pg_temp.id('q'), true) on conflict (team_id) do update set testing = true;
update public.teams set trial_ends_at = '2037-01-10' where id = pg_temp.id('q');
select ok((private.plan_of(pg_temp.id('q'))).paused, 'now the team is paused');
delete from public.notifications;
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.move('m', 'A1', 'D1', '2037-02-07', '09:00') $$, 'the organiser can still move a match');
select is(pg_temp.games('q'), '07/02 09:00-11:40', 'and the game follows');
select lives_ok($$ select pg_temp.move('m', 'A1', 'D1', '2037-02-09', '09:00') $$, 'or put it on another day');
select is(pg_temp.games('q'), '07/02 10:35-11:40, 09/02 09:00-09:30', 'which is a new game');
select lives_ok($$ select pg_temp.score('m', 'A1', 1, 'C1', 0) $$, 'and write results');
select lives_ok($$ select public.cancel_tournament(pg_temp.id('m'), true), public.cancel_tournament(pg_temp.id('m'), false) $$, 'and cancel it and bring it back');
select throws_ok($$ select pg_temp.answers('q', '2037-02-07', 4) $$, 'P0001', 'team_paused', 'but nobody can answer');
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.edit('q', '2037-02-07') $$, 'P0001', 'team_paused', 'or change the price');
select throws_ok($$ select * from public.remind_event((pg_temp.game('q', '2037-02-07')).id) $$, 'P0001', 'team_paused', 'or send reminders');
select pg_temp.act_as_owner();
delete from private.team_billing where team_id = pg_temp.id('q');

-- ---------- players from outside ----------

select pg_temp.time_is('2037-02-01');
select pg_temp.clean(), pg_temp.new_one('n', 'league', 4), pg_temp.weekly('n', 'league'), pg_temp.joins('n', 'A1', 2, 'q'), pg_temp.publish('n'), pg_temp.deliver();
select pg_temp.act_as_owner();
insert into public.event_guests (event_id, team_id, name, user_id) select (pg_temp.game('q', '2037-02-14')).id, pg_temp.id('q'), 'Gil', pg_temp.uid(7);
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('n'), true);
select is(pg_temp.told(), 'Carla event_cancelled 3, Diogo event_cancelled 3, Gil event_cancelled 1, Hugo event_cancelled 3', 'someone who was only going to one game hears about that one');
select pg_temp.act_as_owner();
select is((select n.event_id from public.notifications n where n.user_id = pg_temp.uid(7) and n.type = 'event_cancelled'), (pg_temp.game('q', '2037-02-14')).id, 'and not about another');

-- ---------- who has paid ----------

select pg_temp.act_as(1);
select pg_temp.clean(), pg_temp.new_one('p', 'league', 4), pg_temp.draw('p', 'league'), pg_temp.joins('p', 'A1', 2, 'q');
select set_config('test.revision', pg_temp.mine('p') ->> 'revision', true);
select is((select format('%s|%s', x -> 'entry_cents', x -> 'paid') from pg_temp.mine('p') x), 'null|{}', 'at first there''s no price and nobody has paid');
select lives_ok($$ select public.set_tournament_entry(pg_temp.id('p'), 4000) $$, 'the organiser says what it costs');
select lives_ok($$ select public.mark_tournament_paid(pg_temp.team('p', 'A1'), true) $$, 'and who has paid');
select is((select format('%s|%s|%s', x ->> 'entry_cents', x -> 'paid' ? pg_temp.team('p', 'A1')::text, (select count(*) from jsonb_object_keys(x -> 'paid'))) from pg_temp.mine('p') x), '4000|t|1', 'and sees it');
select lives_ok($$ select public.mark_tournament_paid(pg_temp.team('p', 'A1'), true) $$, 'marking it again changes nothing');
select is(pg_temp.mine('p') ->> 'revision', current_setting('test.revision'), 'it isn''t a change to the tournament');
select throws_ok($$ select public.set_tournament_entry(pg_temp.id('p'), 100001) $$, '23514', null, 'up to €1000');
select throws_ok($$ select public.set_tournament_entry(pg_temp.id('p'), -1) $$, '23514', null, 'and not below zero');
select is(public.tournament_invite(pg_temp.invite('p', 'B1')) ->> 'entry_cents', '4000', 'the invite says what it costs');
select is(public.tournament_invite(pg_temp.invite('p', 'A1')) ? 'paid', false, 'but not who has paid');
select pg_temp.act_as(2);
select is((select format('%s|%s', x -> 'entries' -> 0 ->> 'cents', x -> 'entries' -> 0 ->> 'paid') from jsonb_array_elements(public.my_tournaments()) x), '4000|true', 'the team that paid sees it');
select throws_ok($$ select public.mark_tournament_paid(pg_temp.team('p', 'A1'), false) $$, 'P0001', 'tournament_changed', 'but can''t change it');
select throws_ok($$ select public.set_tournament_entry(pg_temp.id('p'), 0) $$, 'P0001', 'tournament_not_found', 'nor the price');
select pg_temp.act_as(1);
select public.add_tournament_helper(pg_temp.id('p'), 'Árbitro');
select pg_temp.publish('p');
select pg_temp.act_as_owner();
select set_config('test.help', (select code from private.tournament_helpers where tournament_id = pg_temp.id('p')), true);
select pg_temp.act_as(4);
select public.accept_tournament_help(current_setting('test.help'));
select is((select x ? 'entry_cents' or x ? 'paid' from pg_temp.mine('p') x), false, 'a helper sees nothing about it');
select throws_ok($$ select public.mark_tournament_paid(pg_temp.team('p', 'A1'), false) $$, 'P0001', 'tournament_changed', 'and can''t change it');
select is((select jsonb_array_length(x -> 'entries') from jsonb_array_elements(public.my_tournaments()) x), 0, 'nor is there anything about it in their list');
select is((select x ? 'entry_cents' or x ? 'paid' or pg_temp.words(x) ~ '4000' from pg_temp.page('p') x), false, 'the public page says nothing');
select pg_temp.act_as(6);
select is((select x ? 'entry_cents' or x ? 'paid' or pg_temp.words(x) ~ '4000' from public.manager_tournament(pg_temp.id('p')) x), false, 'and neither does the Gestores'' record');
select throws_ok($$ select public.mark_tournament_paid(pg_temp.team('p', 'A1'), false) $$, 'P0001', 'tournament_changed', 'who can''t change it either');
select pg_temp.act_as(2);
select is(pg_temp.info('q', '2037-02-07') -> 'entry', jsonb_build_object('id', pg_temp.team('p', 'A1'), 'cents', 4000, 'paid', true), 'the captain sees it in the game');
select pg_temp.act_as(1);
select public.cancel_tournament(pg_temp.id('p'), true);
select lives_ok($$ select public.mark_tournament_paid(pg_temp.team('p', 'A1'), false) $$, 'it can still change after it''s cancelled, when the money goes back');
select is(pg_temp.mine('p') -> 'paid', '{}'::jsonb, 'and it''s gone');
select lives_ok($$ select public.set_tournament_entry(pg_temp.id('p'), 0) $$, 'and the price can go');
select is(pg_temp.mine('p') -> 'entry_cents', 'null'::jsonb, 'which is the same as not saying one');

-- ---------- doing it again changes nothing ----------

select public.cancel_tournament(pg_temp.id('p'), false);
select pg_temp.deliver();
select pg_temp.act_as_owner();
create temp table before on commit drop as select id, status, starts_at, ends_at from public.events;
do $$ begin perform private.sync_tournament_games(pg_temp.id('p')); perform private.sync_tournament_games(pg_temp.id('p'), true); end $$;
select results_eq('select id, status, starts_at, ends_at from public.events order by id', 'select id, status, starts_at, ends_at from before order by id', 'the same games');
select is(pg_temp.told(), null, 'and no alerts');

select * from finish();
rollback;
