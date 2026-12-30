-- Tournaments, part 1: the draw and the times, tables, results, invites, the public page, publishing, and the Gestores' record
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(308);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.plan_payments;
delete from private.trials;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';

-- Ana organises. Bruno is captain of a team that enters, Carla is anyone else, and Fábio is a Gestor. Gil has a login and no profile.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@test.local' from generate_series(1, 7) n;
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
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as $$ select current_setting('test.now')::timestamptz $$;
create or replace function private.lisbon_today() returns date language sql stable set search_path = '' as $$ select private.lisbon_day(private.clock()) $$;
create function pg_temp.time_is(day date, clock time default '12:00') returns void language sql as $$ select set_config('test.now', ((day + clock) at time zone 'Europe/Lisbon')::text, true) $$;

-- ---------- who can call what ----------

select set_eq(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ select s || '.' || f from unnest(array['public', 'private']) s, unnest(array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) f $$,
  'logged-out visitors can see a published tournament, see an invite and accept it, and nothing else');
select table_privs_are('private', t, r, array[]::text[], t || ' is closed to ' || r)
  from unnest(array['tournaments', 'tournament_teams', 'tournament_matches', 'tournament_payments', 'tournament_requests']) t, unnest(array['anon', 'authenticated', 'service_role']) r;
select is((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relkind = 'r' and has_any_column_privilege('anon', c.oid, 'select, insert, update, references')), 0::bigint, 'and no table is open to them');
select is((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relname like 'tournament%' and c.relkind = 'r' and not c.relrowsecurity),
  0::bigint, 'every table has row security');
select set_eq(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and (p.proname like '%tournament%' or p.proname in ('group_over', 'order_level_teams', 'log_entry', 'six_months_from')) and has_function_privilege('authenticated', p.oid, 'execute') $$,
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like '%tournament%' or p.proname = 'order_level_teams') $$,
  'someone logged in can only call what the app uses');

-- ---------- the price ----------

select results_eq($$ select n, private.tournament_cents(n) from unnest(array[2, 10, 11, 12, 13, 14, 16, 20, 24, 32]) n $$,
  $$ values (2, 1000), (10, 1000), (11, 1100), (12, 1100), (13, 1200), (14, 1200), (16, 1300), (20, 1500), (24, 1700), (32, 2100) $$, 'the price goes up €1 for every 2 teams after 10');

-- ---------- every draw there can be ----------

create temp table settings as
  select row_number() over () as id, * from (
    select 'league' as format, n as teams, legs, 2 as groups, 2 as through, false as third from generate_series(2, 32) n, generate_series(1, 2) legs
    union all select 'knockout', n, 1, 2, 2, third from generate_series(2, 32) n, unnest(array[true, false]) third
    union all select 'groups', n, 1, g, t, third from generate_series(2, 32) n, unnest(array[2, 4, 8]) g, unnest(array[1, 2, 4]) t, unnest(array[true, false]) third
      where private.tournament_fits('groups', n, g, t)) x;
create temp table fixtures as select s.id, f.* from settings s cross join lateral private.tournament_fixtures(s.format, s.teams, s.legs, s.groups, s.through, s.third) f;
create index on fixtures (id, stage, number);
analyze settings, fixtures;

select results_eq($$ select groups, through, min(teams), max(teams) from settings where format = 'groups' group by 1, 2 order by 1, 2 $$,
  $$ values (2, 1, 6, 32), (2, 2, 6, 32), (2, 4, 10, 32), (4, 1, 12, 32), (4, 2, 12, 32), (4, 4, 20, 32), (8, 1, 24, 32), (8, 2, 24, 32) $$, 'groups have at least 3 teams, and someone always goes out');
select is_empty($$ select id from fixtures group by id having min(number) <> 1 or max(number) <> count(*) $$, 'matches are numbered without gaps');
select is_empty($$
  select * from (select s.id, a, b, s.legs as n from settings s, generate_series(1, 32) a, generate_series(1, 32) b
      where s.format <> 'knockout' and a < b and b <= s.teams and (s.format = 'league' or (a - 1) % s.groups = (b - 1) % s.groups)) expected
    full join (select id, least(home_seat, away_seat) as a, greatest(home_seat, away_seat) as b, count(*) as n from fixtures where stage = 'table' group by 1, 2, 3) made using (id, a, b)
  where expected.n is distinct from made.n $$,
  'in a table, every two teams meet once, or twice in a league with two legs, and nobody plays anyone else');
select is_empty($$ select s.id from settings s join fixtures f on f.id = s.id and f.stage = 'table' where s.legs = 2 group by s.id, least(home_seat, away_seat), greatest(home_seat, away_seat)
    having min(home_seat) = max(home_seat) $$, 'the second time, the other team comes first');
select is_empty($$ select id, round, seat from (select id, round, home_seat as seat from fixtures where stage = 'table' union all select id, round, away_seat from fixtures where stage = 'table') x
    group by id, round, seat having count(*) > 1 $$, 'a team plays at most once in each round');
select is_empty($$ select s.id from settings s left join fixtures f on f.id = s.id and f.stage = 'knockout' where s.format <> 'league' group by s.id, s.format, s.teams, s.groups, s.through
    having count(f.id) <> case s.format when 'knockout' then s.teams else s.groups * s.through end - 1 $$, 'a knockout takes one match for each team that goes out');
select is_empty($$ select s.id, x.place from settings s, unnest(array(select p || chr(64 + g) from generate_series(1, s.through) p, generate_series(1, s.groups) g)) x (place)
    where s.format = 'groups' and (select count(*) from fixtures f where f.id = s.id and (f.home_from = x.place or f.away_from = x.place)) <> 1 $$, 'everyone who goes through has a place in the knockout, once');
select is_empty($$ select s.id, seat from settings s, generate_series(1, 32) seat where s.format = 'knockout' and seat <= s.teams
    and (select count(*) from fixtures f where f.id = s.id and (f.home_seat = seat or f.away_seat = seat)) <> 1 $$, 'and in a straight knockout, every team starts once');
select is_empty($$ select f.id, f.number from fixtures f where f.stage = 'knockout' and f.round > 2
    and (select count(*) from fixtures n where n.id = f.id and 'W' || f.number in (n.home_from, n.away_from) and n.number > f.number and n.round = f.round / 2) <> 1 $$, 'each winner goes to one match of the next round');
select is_empty($$ select f.id from fixtures f where f.stage = 'knockout' and f.round = 2 and f.number <> (select max(number) from fixtures n where n.id = f.id) $$, 'the final comes last');
select is_empty($$ select s.id from settings s where (select count(*) from fixtures f where f.id = s.id and f.stage = 'third')
    <> case when s.third and case s.format when 'knockout' then s.teams when 'groups' then s.groups * s.through end >= 4 then 1 else 0 end $$, 'the third-place match needs two semi-finals');
-- Whoever comes out of the same group can only meet again in the last round that allows it.
select is_empty($$
  with recursive path as (
    select f.id, x.place, f.number, f.round from fixtures f join settings s on s.id = f.id and s.format = 'groups' and s.through = 2, lateral (values (f.home_from), (f.away_from)) x (place) where x.place ~ '^\d'
    union all select p.id, p.place, n.number, n.round from path p join fixtures n on n.id = p.id and n.stage = 'knockout' and 'W' || p.number in (n.home_from, n.away_from))
  select a.id from path a join path b on b.id = a.id and b.number = a.number and right(a.place, 1) = right(b.place, 1) and a.place < b.place where a.round > 2 $$, 'two teams from the same group can only meet again in the final');

create temp table times as
  select s.id, w.weekly, p.pitches, d.per_day, t.* from settings s
    cross join unnest(array[true, false]) w (weekly) cross join unnest(array[1, 2, 3, 5]) p (pitches) cross join unnest(array[1, 7, 20]) d (per_day)
    cross join lateral private.tournament_times(s.format, s.teams, s.legs, s.groups, s.through, s.third, w.weekly, p.pitches, d.per_day) t
  where s.teams in (2, 3, 4, 5, 6, 7, 10, 12, 13, 16, 20, 21, 24, 32) and (d.per_day = 7 or not w.weekly);
analyze times;
select ok((select count(distinct (id, weekly, pitches, per_day)) from times) > 1500, 'more than 1500 timetables were tried');
select is_empty($$ select 1 from times group by id, weekly, pitches, per_day, day, turn, pitch having count(*) > 1 $$, 'a pitch never has two matches at once');
select is_empty($$ select 1 from times where pitch not between 1 and pitches or (not weekly and turn >= per_day) $$, 'and there are no more pitches, or matches in a day, than there are');
select is_empty($$ select 1 from (select t.*, x.seat from times t join fixtures f using (id, number), lateral (values (f.home_seat), (f.away_seat)) x (seat) where x.seat is not null and f.stage = 'table') y
    group by id, weekly, pitches, per_day, day, turn, seat having count(*) > 1 $$, 'a team never plays twice at once');
select is_empty($$ select 1 from (select t.*, x.seat from times t join fixtures f using (id, number), lateral (values (f.home_seat), (f.away_seat)) x (seat) where x.seat is not null and t.weekly) y
    group by id, pitches, day, seat having count(*) > 1 $$, 'with a round a week, a team plays once a week');
create temp table spans as select id, weekly, pitches, per_day, f.stage, f.round, min(day * 1000 + turn) as first, max(day * 1000 + turn) as last from times join fixtures f using (id, number) group by 1, 2, 3, 4, 5, 6;
create index on spans (id, weekly, pitches, per_day);
analyze spans;
select is_empty($$ select 1 from spans a join spans b using (id, weekly, pitches, per_day) where b.stage <> 'table' and a.last >= b.first
    and (a.stage = 'table' or (b.stage = 'knockout' and a.round > b.round) or (a.stage = 'third' and b.stage = 'knockout') and b.round = 2 or (b.stage = 'third' and a.round = 4)) $$,
  'every round of the knockout waits for the ones it depends on, and the third place comes before the final');

-- ---------- helpers: whole tournaments, through the functions the app calls ----------

/* Ana's tournament, with teams T1 to Tn, drawn. */
create function pg_temp.new_one(p_key text, p_format text, p_teams int, p_legs int default 1, p_groups int default 2, p_through int default 2, p_third boolean default true) returns uuid language plpgsql as $$
begin
  perform pg_temp.act_as(1);
  perform pg_temp.keep(p_key, public.create_tournament('Torneio ' || p_key, 'Pavilhão', '', '2037-02-07', p_format, true));
  perform public.add_tournament_teams(pg_temp.id(p_key), array(select 'T' || n from generate_series(1, p_teams) n));
  perform public.plan_tournament(pg_temp.id(p_key), p_format, p_legs, p_groups, p_through, p_third, '2037-02-07', '10:00', '19:00', false, 2, 30, 5, true);
  return pg_temp.id(p_key);
end $$;
/* Fábio publishes it. */
create function pg_temp.publish(p_key text, p_teams int default null, p_cents int default 1000) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.act_as(6);
  v := public.activate_tournament(gen_random_uuid(), pg_temp.id(p_key), coalesce(p_teams, jsonb_array_length(public.manager_tournament(pg_temp.id(p_key)) -> 'team_names')), p_cents, 'MB Way');
  perform pg_temp.act_as(1);
  return v;
end $$;
create function pg_temp.mine(p_key text) returns jsonb language sql as $$ select public.my_tournament(pg_temp.id(p_key)) $$;
/* Reads past the rules, to check what's stored. */
create function pg_temp.team(p_key text, p_name text) returns uuid language sql security definer as $$ select id from private.tournament_teams where tournament_id = pg_temp.id(p_key) and name = p_name $$;
create function pg_temp.invite(p_key text, p_name text) returns text language sql security definer as $$ select code from private.tournament_teams where tournament_id = pg_temp.id(p_key) and name = p_name $$;
create function pg_temp.code(p_key text) returns text language sql security definer as $$ select code from private.tournaments where id = pg_temp.id(p_key) $$;
create function pg_temp.match(p_key text, p_number int) returns private.tournament_matches language sql security definer as $$ select * from private.tournament_matches where tournament_id = pg_temp.id(p_key) and number = p_number $$;
create function pg_temp.between(p_key text, p_home text, p_away text) returns private.tournament_matches language sql security definer as
  $$ select * from private.tournament_matches where tournament_id = pg_temp.id(p_key) and stage = 'table' and home_id in (pg_temp.team(p_key, p_home), pg_temp.team(p_key, p_away)) and away_id in (pg_temp.team(p_key, p_home), pg_temp.team(p_key, p_away)) limit 1 $$;
/* The score by team, whichever comes first in the match. */
create function pg_temp.score(p_key text, p_one text, p_goals int, p_other text, p_against int) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.between(p_key, p_one, p_other);
begin
  if m.home_id = pg_temp.team(p_key, p_one) then perform public.save_tournament_result(m.id, p_goals, p_against, m.version);
  else perform public.save_tournament_result(m.id, p_against, p_goals, m.version); end if;
end $$;
create function pg_temp.result(p_key text, p_number int, p_home int, p_away int, p_home_pens int default null, p_away_pens int default null, p_no_show text default null) returns void language plpgsql as $$
declare m private.tournament_matches := pg_temp.match(p_key, p_number);
begin
  perform public.save_tournament_result(m.id, p_home, p_away, m.version, p_home_pens, p_away_pens, p_no_show);
end $$;
create function pg_temp.names(p_key text, p_number int) returns text language sql security definer as
  $$ select coalesce(h.name, m.home_from) || ' - ' || coalesce(a.name, m.away_from) from private.tournament_matches m left join private.tournament_teams h on h.id = m.home_id left join private.tournament_teams a on a.id = m.away_id
     where m.tournament_id = pg_temp.id(p_key) and m.number = p_number $$;
/* "1 T2 6p +3 (5)" */
create function pg_temp.standings(p_key text) returns text language sql security definer as
  $$ select string_agg(r.place || ' ' || x.name || ' ' || r.points || 'p ' || (r.goals_for - r.goals_against) || ' ' || r.goals_for || case when r.level then '?' else '' end, ', ' order by r.group_no, r.place, x.name)
     from private.tournament_table(pg_temp.id(p_key)) r join private.tournament_teams x on x.id = r.team_id $$;
create function pg_temp.podium(p_key text) returns text language sql security definer as
  $$ select string_agg(p.place || ' ' || x.name, ', ' order by p.place) from private.tournament_podium(pg_temp.id(p_key)) p join private.tournament_teams x on x.id = p.team_id $$;
create function pg_temp.over(p_key text) returns boolean language sql security definer as $$ select finished_at is not null from private.tournaments where id = pg_temp.id(p_key) $$;
/* Starts the next scenario without the ones before, because a person can only have 3 unpublished. */
create function pg_temp.clean() returns void language sql security definer as $$ delete from private.manager_log; delete from private.tournaments; delete from public.notifications $$;
create function pg_temp.act_as_owner() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create function pg_temp.seat(p_team uuid) returns int language sql security definer as $$ select seat from private.tournament_teams where id = p_team $$;
/* In each group, the lower seat always wins. */
create function pg_temp.play_groups(p_key text) returns void language plpgsql as $$
declare i int; m private.tournament_matches; h int; a int;
begin
  for i in 1..6 loop
    m := pg_temp.match(p_key, i);
    h := pg_temp.seat(m.home_id); a := pg_temp.seat(m.away_id);
    perform public.save_tournament_result(m.id, case when h < a then 2 else 0 end, case when h < a then 0 else 2 end, m.version);
  end loop;
end $$;
create function pg_temp.at_seat(p_key text, p_seat int) returns text language sql security definer as $$ select name from private.tournament_teams where tournament_id = pg_temp.id(p_key) and seat = p_seat $$;
create function pg_temp.lost_by(p_key text, p_team uuid) returns text language sql security definer as
  $$ select count(*) filter (where auto and case when home_id = p_team then home_goals = 0 and away_goals = 3 and no_show = 'home' else away_goals = 0 and home_goals = 3 and no_show = 'away' end) || ' of ' || count(*)
     from private.tournament_matches where tournament_id = pg_temp.id(p_key) and p_team in (home_id, away_id) $$;
/* Random scores, in the order of the matches, with ties sorted out by the organiser. Returns what went wrong. */
create function pg_temp.play(p_key text) returns text language plpgsql as $$
declare
  m jsonb; v jsonb; g jsonb; a int; b int; n int := 0;
begin
  loop
    v := pg_temp.mine(p_key);
    for g in select * from jsonb_array_elements(v -> 'level') loop
      perform public.order_level_teams(pg_temp.id(p_key), array(select x::uuid from jsonb_array_elements_text(g) x order by random()));
    end loop;
    v := pg_temp.mine(p_key);
    select x into m from jsonb_array_elements(v -> 'matches') x where x ->> 'home_goals' is null order by (x ->> 'number')::int limit 1;
    exit when m is null;
    n := n + 1;
    if n > 600 then return 'never ends'; end if;
    if m ->> 'home' is null or m ->> 'away' is null then return 'nobody to play match ' || (m ->> 'number'); end if;
    a := floor(random() * 3); b := floor(random() * 3);
    perform public.save_tournament_result((m ->> 'id')::uuid, a, b, (m ->> 'version')::int, case when a = b then 4 end, case when a = b then 3 end);
  end loop;
  v := pg_temp.mine(p_key);
  if v ->> 'state' <> 'finished' then return 'state ' || (v ->> 'state'); end if;
  if v -> 'podium' ->> '1' is null then return 'no winner'; end if;
  return null;
end $$;
create function pg_temp.play_all() returns setof text language plpgsql as $$
declare s record; v text;
begin
  for s in select * from (values ('league', 2, 1, 2, 2), ('league', 5, 2, 2, 2), ('league', 10, 1, 2, 2), ('knockout', 2, 1, 2, 2), ('knockout', 3, 1, 2, 2), ('knockout', 5, 1, 2, 2), ('knockout', 8, 1, 2, 2), ('knockout', 17, 1, 2, 2),
      ('knockout', 32, 1, 2, 2), ('groups', 6, 1, 2, 1), ('groups', 7, 1, 2, 2), ('groups', 10, 1, 2, 2), ('groups', 11, 1, 2, 4), ('groups', 13, 1, 4, 1), ('groups', 16, 1, 4, 2), ('groups', 20, 1, 4, 4), ('groups', 24, 1, 8, 1), ('groups', 32, 1, 8, 2)) x (format, teams, legs, groups, through) loop
    perform pg_temp.act_as_owner();
    perform pg_temp.clean();
    perform pg_temp.new_one('any', s.format, s.teams, s.legs, s.groups, s.through);
    perform pg_temp.publish('any');
    v := pg_temp.play('any');
    if v is not null then return next format('%s with %s teams, %s groups, %s through: %s', s.format, s.teams, s.groups, s.through, v); end if;
  end loop;
end $$;
create function pg_temp.lost_alone() returns bigint language sql security definer as $$ select count(*) from private.tournament_matches where auto $$;
/* The latest alerts of one type: who gets them, and what they say. */
create function pg_temp.alerts(p_type text) returns setof public.notifications language sql security definer as $$ select * from public.notifications where type = p_type order by created_at, id $$;
create function pg_temp.request(p_key text) returns private.tournament_requests language sql security definer as $$ select * from private.tournament_requests where tournament_id = pg_temp.id(p_key) and closed_at is null $$;
create function pg_temp.seats(p_key text) returns text language sql security definer as $$ select string_agg(name, ' ' order by seat) from private.tournament_teams where tournament_id = pg_temp.id(p_key) $$;
create function pg_temp.hours(p_key text) returns text language sql security definer as $$ select string_agg(to_char(starts_at at time zone 'Europe/Lisbon', 'DD/MM HH24:MI') || ' c' || pitch, ', ' order by number) from private.tournament_matches where tournament_id = pg_temp.id(p_key) $$;
create function pg_temp.row_of(p_key text) returns private.tournaments language sql security definer as $$ select * from private.tournaments where id = pg_temp.id(p_key) $$;
create function pg_temp.invited(p_key text, p_name text) returns private.tournament_teams language sql security definer as $$ select * from private.tournament_teams where tournament_id = pg_temp.id(p_key) and name = p_name $$;
/* What the sender picks up now: "tournament_requested m6@test.local". */
create function pg_temp.sent() returns text language sql security definer as
  $$ select string_agg(format('%s %s', i ->> 'type', i ->> 'email'), ', ' order by i ->> 'type') from jsonb_array_elements(private.claim_notifications(private.secret('notifications_key')) -> 'items') i $$;
create function pg_temp.paid_for(p_key text) returns text language sql security definer as $$ select places || ' until ' || (private.lisbon_day(ends_at) - 1) from private.tournaments where id = pg_temp.id(p_key) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.time_is('2037-02-01');

-- ---------- any tournament can be played to the end ----------

select is_empty('select * from pg_temp.play_all()', 'every format can be played to a winner');
select pg_temp.act_as_owner();
select pg_temp.clean();

-- ---------- the table ----------

select pg_temp.new_one('liga', 'league', 4);
select pg_temp.publish('liga');
select is(pg_temp.standings('liga'), '1 T1 0p 0 0?, 1 T2 0p 0 0?, 1 T3 0p 0 0?, 1 T4 0p 0 0?', 'everyone starts level');
select is(pg_temp.mine('liga') -> 'level', '[]', 'and nobody is asked to choose before it''s over');
select pg_temp.score('liga', 'T1', 2, 'T2', 0);
select pg_temp.score('liga', 'T1', 0, 'T3', 1);
select pg_temp.score('liga', 'T1', 3, 'T4', 0);
select pg_temp.score('liga', 'T2', 2, 'T3', 0);
select pg_temp.score('liga', 'T2', 1, 'T4', 1);
select is(pg_temp.standings('liga'), '1 T1 6p 4 5, 2 T2 4p 0 3, 3 T3 3p -1 1, 4 T4 1p -3 1', 'three points for a win and one for a draw');
select is(pg_temp.over('liga'), false, 'a match is missing');
select is(pg_temp.podium('liga'), null, 'so there is no winner yet');
select pg_temp.score('liga', 'T3', 5, 'T4', 0);
select is(pg_temp.standings('liga'), '1 T3 6p 4 6, 2 T1 6p 4 5, 3 T2 4p 0 3, 4 T4 1p -8 1', 'level on points and goal difference: whoever scored more is first');
select is(pg_temp.podium('liga'), '1 T3, 2 T1, 3 T2, 4 T4', 'the last match decides the places');
select ok(pg_temp.over('liga'), 'and it''s finished');
-- The same points, difference and goals. T3 beat T1.
select pg_temp.score('liga', 'T3', 4, 'T4', 0);
select pg_temp.score('liga', 'T2', 1, 'T3', 0);
select pg_temp.score('liga', 'T1', 3, 'T4', 0);
select is(pg_temp.standings('liga'), '1 T3 6p 4 5, 2 T1 6p 4 5, 3 T2 4p -1 2, 4 T4 1p -7 1', 'level in everything: the match between them decides');

-- Nothing separates them: every match ends 1–1.
select pg_temp.new_one('iguais', 'league', 3);
select pg_temp.publish('iguais');
select pg_temp.score('iguais', 'T1', 1, 'T2', 1);
select pg_temp.score('iguais', 'T1', 1, 'T3', 1);
select pg_temp.score('iguais', 'T2', 1, 'T3', 1);
select is(jsonb_array_length(pg_temp.mine('iguais') -> 'level'), 1, 'then the organiser is asked');
select is(pg_temp.over('iguais'), false, 'and it isn''t over until they answer');
select throws_ok($$ select public.order_level_teams(pg_temp.id('iguais'), array[pg_temp.team('iguais', 'T2'), pg_temp.team('iguais', 'T1')]) $$, 'P0001', 'tournament_changed', 'with all the teams that are level');
select throws_ok($$ select public.order_level_teams(pg_temp.id('iguais'), array[pg_temp.team('iguais', 'T2'), pg_temp.team('iguais', 'T1'), pg_temp.team('iguais', 'T1')]) $$, 'P0001', 'tournament_changed', 'each one once');
select lives_ok($$ select public.order_level_teams(pg_temp.id('iguais'), array[pg_temp.team('iguais', 'T2'), pg_temp.team('iguais', 'T3'), pg_temp.team('iguais', 'T1')]) $$, 'the organiser chooses');
select is(pg_temp.podium('iguais'), '1 T2, 2 T3, 3 T1', 'and that''s the order');
select pg_temp.score('iguais', 'T1', 2, 'T2', 2);
select is(pg_temp.standings('iguais'), '1 T1 2p 0 3?, 1 T2 2p 0 3?, 3 T3 2p 0 2', 'when other teams are level, the old choice doesn''t count');
select is(pg_temp.over('iguais'), false, 'so it has to be made again');

-- ---------- groups, the knockout and corrections ----------

select pg_temp.new_one('taça', 'groups', 6);
select pg_temp.publish('taça');
select is((select count(*) from jsonb_array_elements(pg_temp.mine('taça') -> 'matches')), 10::bigint, '6 teams in 2 groups play 10 matches');
select is(pg_temp.names('taça', 7), '1A - 2B', 'the semi-finals wait for the groups');
select throws_ok($$ select public.save_tournament_result((pg_temp.match('taça', 7)).id, 1, 0, 0) $$, 'P0001', 'tournament_changed', 'nobody can play a match without teams');
select pg_temp.play_groups('taça');
select is(pg_temp.names('taça', 7), pg_temp.at_seat('taça', 1) || ' - ' || pg_temp.at_seat('taça', 4), 'the first of group A meets the second of group B');
select is(pg_temp.names('taça', 8), pg_temp.at_seat('taça', 2) || ' - ' || pg_temp.at_seat('taça', 3), 'and the other way around');
select throws_ok($$ select pg_temp.result('taça', 7, 1, 1) $$, '23514', 'penalties_needed', 'a draw in the knockout needs penalties');
select throws_ok($$ select pg_temp.result('taça', 7, 1, 1, 4, 4) $$, '23514', 'penalties_needed', 'that someone wins');
select lives_ok($$ select pg_temp.result('taça', 7, 1, 1, 3, 4) $$, 'with penalties it''s written');
select is(pg_temp.names('taça', 10), pg_temp.at_seat('taça', 4) || ' - W8', 'whoever won on penalties is in the final');
select is(pg_temp.names('taça', 9), pg_temp.at_seat('taça', 1) || ' - L8', 'and whoever lost plays for third place');
select lives_ok($$ select pg_temp.result('taça', 7, 2, 1, 3, 4) $$, 'a score can be corrected before the next match');
select is((pg_temp.match('taça', 7)).home_pens, null, 'without a draw, penalties aren''t kept');
select is(pg_temp.names('taça', 10), pg_temp.at_seat('taça', 1) || ' - W8', 'and the final changes');
select pg_temp.result('taça', 8, 0, 3);
select pg_temp.result('taça', 9, 1, 0);
select throws_ok($$ select pg_temp.result('taça', 7, 0, 1) $$, 'P0001', 'next_match_played', 'but not once the losers played');
select throws_ok($$ select public.clear_tournament_result((pg_temp.match('taça', 7)).id, (pg_temp.match('taça', 7)).version) $$, 'P0001', 'next_match_played', 'or be cleared');
select throws_ok($$ select pg_temp.result('taça', 1, 1, 1) $$, 'P0001', 'next_match_played', 'nor can a group change who went through');
select is((pg_temp.match('taça', 7)).home_goals, 2::smallint, 'nothing changed');
select lives_ok($$ select pg_temp.result('taça', 7, 5, 1) $$, 'a correction that changes nobody''s way is fine');
select is(pg_temp.over('taça'), false, 'the final is missing');
select pg_temp.result('taça', 10, 0, 1);
select is(pg_temp.podium('taça'), format('1 %s, 2 %s, 3 %s, 4 %s', pg_temp.at_seat('taça', 3), pg_temp.at_seat('taça', 1), pg_temp.at_seat('taça', 4), pg_temp.at_seat('taça', 2)), 'the first four');
select ok(pg_temp.over('taça'), 'and it''s finished');
select is(pg_temp.mine('taça') ->> 'state', 'finished', 'which shows');
select lives_ok($$ select public.clear_tournament_result((pg_temp.match('taça', 10)).id, (pg_temp.match('taça', 10)).version) $$, 'the final can be cleared');
select is(pg_temp.over('taça'), false, 'and then it isn''t');
select throws_ok($$ select public.save_tournament_result((pg_temp.match('taça', 10)).id, 1, 0, 0) $$, 'P0001', 'tournament_changed', 'two people writing at once: the second one is told');
select throws_ok($$ select pg_temp.result('taça', 10, 100, 0) $$, '23514', 'bad_result', 'a score has limits');
select throws_ok($$ select pg_temp.result('taça', 10, 1, null) $$, '23514', 'bad_result', 'and two sides');
select throws_ok($$ select pg_temp.result('taça', 10, null, null, null, null, 'both') $$, '23514', 'bad_result', 'one of the teams didn''t turn up, not both');
select pg_temp.result('taça', 10, null, null, null, null, 'home');
select is((select format('%s-%s %s', home_goals, away_goals, no_show) from pg_temp.match('taça', 10)), '0-3 home', 'a team that doesn''t turn up loses 3–0');

-- ---------- teams that leave ----------

select pg_temp.act_as_owner();
select pg_temp.clean();
select pg_temp.new_one('saem', 'groups', 6);
select throws_ok($$ select public.withdraw_tournament_team(pg_temp.team('saem', 'T1'), true) $$, 'P0001', 'tournament_not_published', 'before publishing, a team is just removed');
select pg_temp.publish('saem');
select pg_temp.result('saem', 1, 1, 0);
select throws_ok($$ select public.remove_tournament_team(pg_temp.team('saem', 'T1')) $$, 'P0001', 'tournament_started', 'after the first result it can''t be removed');
select pg_temp.keep('leaver', (pg_temp.match('saem', 1)).home_id);
select lives_ok($$ select public.withdraw_tournament_team(pg_temp.id('leaver'), true) $$, 'it leaves');
select is(pg_temp.lost_by('saem', pg_temp.id('leaver')), '1 of 2', 'it loses what it hadn''t played, and keeps what it had');
select is(pg_temp.lost_alone(), 1::bigint, 'and nobody else''s match changes');
select lives_ok($$ select public.withdraw_tournament_team(pg_temp.id('leaver'), false) $$, 'it can come back');
select is(pg_temp.lost_by('saem', pg_temp.id('leaver')), '0 of 2', 'and has those matches to play again');
select pg_temp.play_groups('saem');
-- The first of group A leaves: its semi-final is lost, and then the match for third place.
select pg_temp.keep('leaver', pg_temp.team('saem', pg_temp.at_seat('saem', 1)));
select public.withdraw_tournament_team(pg_temp.id('leaver'), true);
select is(pg_temp.names('saem', 10), pg_temp.at_seat('saem', 4) || ' - W8', 'in the knockout, the other team goes through');
select pg_temp.result('saem', 8, 1, 0);
select is(pg_temp.lost_by('saem', pg_temp.id('leaver')), '2 of 4', 'as soon as the next opponent is known, that''s lost too');
-- Both leave before they meet: it's lost by whoever left first, so it never stops there.
select public.withdraw_tournament_team(pg_temp.team('saem', pg_temp.at_seat('saem', 2)), true) from (select pg_temp.time_is('2037-02-01', '13:00')) x;
select public.withdraw_tournament_team(pg_temp.team('saem', pg_temp.at_seat('saem', 4)), true) from (select pg_temp.time_is('2037-02-01', '14:00')) x;
select is(pg_temp.podium('saem'), format('1 %s, 2 %s, 3 %s, 4 %s', pg_temp.at_seat('saem', 4), pg_temp.at_seat('saem', 2), pg_temp.at_seat('saem', 3), pg_temp.at_seat('saem', 1)), 'and with everyone gone there''s still an end');
select ok(pg_temp.over('saem'), 'it''s finished');

-- ---------- creating and preparing ----------

select pg_temp.act_as_owner();
select pg_temp.clean();
select pg_temp.time_is('2037-02-01');
select pg_temp.act_as(2);
select throws_ok($$ select public.create_tournament('Taça', 'Pavilhão', '', '2037-02-07', 'league', false) $$, 'P0001', 'adults_only', 'the first time, the organiser says they''re 18 or older');
select throws_ok($$ select public.create_tournament('Taça', 'Pavilhão', '', '2037-01-31', 'league', true) $$, 'P0001', 'bad_date', 'the first day can''t be in the past');
select throws_ok($$ select public.create_tournament('T', 'Pavilhão', '', '2037-02-07', 'league', true) $$, '23514', null, 'it needs a name');
select throws_ok($$ select public.create_tournament('Taça', 'Pavilhão', '', '2037-02-07', 'cup', true) $$, '23514', null, 'and one of the formats');
select lives_ok($$ select pg_temp.keep('b1', public.create_tournament('  Taça  ', 'Pavilhão', null, '2037-02-07', 'league', true)) $$, 'nobody needs a team to create one');
select is((pg_temp.row_of('b1')).name, 'Taça', 'without the spaces around the name');
select lives_ok($$ select pg_temp.keep('b2', public.create_tournament('Taça 2', 'Pavilhão', '', '2037-02-07', 'league', false)) $$, 'the second time it isn''t asked again');
select lives_ok($$ select pg_temp.keep('b3', public.create_tournament('Taça 3', 'Pavilhão', '', '2037-02-07', 'league', false)) $$, 'up to 3');
select throws_ok($$ select public.create_tournament('Taça 4', 'Pavilhão', '', '2037-02-07', 'league', false) $$, 'P0001', 'too_many_tournaments', 'unpublished tournaments');
select lives_ok($$ select public.delete_tournament(pg_temp.id('b3')) $$, 'one of them is deleted');
select lives_ok($$ select pg_temp.keep('b3', public.create_tournament('Taça 4', 'Pavilhão', '', '2037-02-07', 'league', false)) $$, 'and there''s room again');
select pg_temp.act_as(7);
select throws_ok($$ select public.create_tournament('Taça', 'Pavilhão', '', '2037-02-07', 'league', true) $$, 'P0001', 'no_profile', 'a login without a profile can''t');

select pg_temp.act_as(1);
select pg_temp.keep('a', public.create_tournament('Taça da Ana', 'Pavilhão Municipal', 'Rua 1', '2037-02-07', 'league', true));
select throws_ok($$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, '2037-02-07', '10:00', '19:00', false, 1, 30, 5, true) $$, 'P0001', 'teams_dont_fit', 'without teams there''s nothing to draw');
select lives_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array[' Os  Tigres ', '', 'Leões', '  ', 'Águias', 'Dragões']) $$, 'several teams at once');
select is(pg_temp.seats('a'), 'Os Tigres Leões Águias Dragões', 'tidied up, without the empty ones');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['os tigres']) $$, 'P0001', 'team_name_taken', 'no two teams have the same name');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['Novos', 'NOVOS']) $$, 'P0001', 'team_name_taken', 'not even in the same go');
select throws_ok($$ select public.rename_tournament_team(pg_temp.team('a', 'Leões'), 'ÁGUIAS') $$, 'P0001', 'team_name_taken', 'nor by changing it');
select lives_ok($$ select public.rename_tournament_team(pg_temp.team('a', 'Leões'), 'leões') $$, 'the same name in small letters is fine');
select lives_ok($$ select public.rename_tournament_team(pg_temp.team('a', 'leões'), 'Leões FC') $$, 'the organiser can change a name');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array(select 'E' || n from generate_series(1, 29) n)) $$, 'P0001', 'tournament_full', 'at most 32 teams');
select throws_ok($$ select public.plan_tournament(pg_temp.id('a'), 'groups', 1, 2, 2, true, '2037-02-07', '10:00', '19:00', false, 1, 30, 5, true) $$, 'P0001', 'teams_dont_fit', '4 teams are too few for groups');
select lives_ok($$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, '2037-02-07', '10:00', '11:00', false, 1, 25, 5, true) $$, 'they are drawn');
select is(pg_temp.hours('a'), '07/02 10:00 c1, 07/02 10:30 c1, 07/02 11:00 c1, 08/02 10:00 c1, 08/02 10:30 c1, 08/02 11:00 c1', 'and what doesn''t fit in the first day goes to the next');
select set_config('test.seats', pg_temp.seats('a'), true);
select lives_ok($$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, '2037-03-26', '21:00', '21:00', true, 2, 40, 5, false) $$, 'or a round each week');
select is(pg_temp.hours('a'), '26/03 21:00 c1, 26/03 21:00 c2, 02/04 21:00 c1, 02/04 21:00 c2, 09/04 21:00 c1, 09/04 21:00 c2', 'at the same time after the clocks change');
select is(pg_temp.seats('a'), current_setting('test.seats'), 'without drawing again');
select throws_ok($$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, '2037-02-07', '23:30', '23:30', true, 1, 40, 5, false) $$, 'P0001', 'round_too_long', 'a round has to fit in its day');
select throws_ok($$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, null, '10:00', '11:00', false, 1, 25, 5, true) $$, 'P0001', 'bad_date', 'it needs a first day');
select pg_temp.keep('m1', (pg_temp.match('a', 1)).id);
select lives_ok($$ select public.move_tournament_match(pg_temp.id('m1'), '2037-03-28', '18:15', 3) $$, 'a match can be moved by hand');
select throws_ok($$ select public.move_tournament_match(pg_temp.id('m1'), '2037-10-15', '18:15', 3) $$, 'P0001', 'tournament_too_long', 'but not beyond the 6 months');
select throws_ok($$ select public.move_tournament_match(pg_temp.id('m1'), '2037-03-25', '18:15', 3) $$, 'P0001', 'bad_date', 'or before the first day');
select set_config('test.first', pg_temp.at_seat('a', 1), true), set_config('test.second', pg_temp.at_seat('a', 2), true);
select lives_ok($$ select public.swap_tournament_teams(pg_temp.id('a'), pg_temp.team('a', pg_temp.at_seat('a', 1)), pg_temp.team('a', pg_temp.at_seat('a', 2))) $$, 'two teams change places');
select is(pg_temp.at_seat('a', 1) || pg_temp.at_seat('a', 2), current_setting('test.second') || current_setting('test.first'), 'one goes to the other''s');
select throws_ok($$ select public.swap_tournament_teams(pg_temp.id('a'), pg_temp.team('a', 'Águias'), pg_temp.team('a', 'Águias')) $$, 'P0001', 'tournament_changed', 'it takes two');
select is((select string_agg(distinct n, ' ') from generate_series(1, 6) i, regexp_split_to_table(pg_temp.names('a', i), ' - ') n), 'Águias Dragões Leões FC Os Tigres', 'everyone still plays');
select alike(pg_temp.hours('a'), '28/03 18:15 c3, 26/03 21:00 c2,%', 'and what was moved by hand stays');
select lives_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['Panteras']) $$, 'another team');
select is((select count(*) from jsonb_array_elements(pg_temp.mine('a') -> 'matches')), 10::bigint, 'makes the matches again');
select throws_ok($$ select public.move_tournament_match(pg_temp.id('m1'), '2037-03-28', '18:15', 3) $$, 'P0001', 'tournament_changed', 'so the old ones are gone');
select lives_ok($$ select public.remove_tournament_team(pg_temp.team('a', 'Panteras')) $$, 'and one less');
select is((select count(*) from jsonb_array_elements(pg_temp.mine('a') -> 'matches')), 6::bigint, 'makes them again too');
select throws_ok($$ select public.plan_tournament(pg_temp.id('a'), 'league', 2, 2, 2, true, '2037-02-07', '21:00', '21:00', true, 2, 40, 5, false) from public.add_tournament_teams(pg_temp.id('a'), array(select 'X' || n from generate_series(1, 12) n)) $$,
  'P0001', 'tournament_too_long', 'a tournament has to fit in 6 months');
select lives_ok($$ select public.update_tournament(pg_temp.id('a'), 'Taça da Ana', 'Pavilhão Novo', '', '2037-03-27') $$, 'the first day can change');
select alike(pg_temp.hours('a'), '27/03 21:00 c1,%', 'and the matches with it');
select lives_ok($$ select public.set_tournament_prizes(pg_temp.id('a'), array[' €200 e taça ', '', 'Medalhas', '', null]) $$, 'prizes for the places');
select is((pg_temp.row_of('a')).prizes, array['€200 e taça', '', 'Medalhas'], 'without the empty ones at the end');
select throws_ok($$ select public.set_tournament_prizes(pg_temp.id('a'), array[repeat('x', 81)]) $$, '23514', 'too_long', 'not too long');
select throws_ok($$ select public.save_tournament_result((pg_temp.match('a', 1)).id, 1, 0, 0) $$, 'P0001', 'tournament_not_published', 'results only after publishing');

-- Nobody else can touch it, or see it.
select pg_temp.act_as(3);
select throws_ok(f, 'P0001', 'tournament_not_found', 'someone else can''t: ' || substr(f, 15, 40)) from unnest(array[
  $$ select public.my_tournament(pg_temp.id('a')) $$,
  $$ select public.update_tournament(pg_temp.id('a'), 'Minha', 'Pavilhão', '', '2037-02-07') $$,
  $$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, '2037-02-07', '10:00', '11:00', false, 1, 25, 5, true) $$,
  $$ select public.swap_tournament_teams(pg_temp.id('a'), pg_temp.team('a', 'Leões FC'), pg_temp.team('a', 'Águias')) $$,
  $$ select public.move_tournament_match((pg_temp.match('a', 1)).id, '2037-03-28', '18:15', 3) $$,
  $$ select public.set_tournament_prizes(pg_temp.id('a'), '{}') $$,
  $$ select public.add_tournament_teams(pg_temp.id('a'), array['Intrusos']) $$,
  $$ select public.rename_tournament_team(pg_temp.team('a', 'Leões FC'), 'Outros') $$,
  $$ select public.remove_tournament_team(pg_temp.team('a', 'Leões FC')) $$,
  $$ select public.confirm_tournament_team(pg_temp.team('a', 'Leões FC'), true) $$,
  $$ select public.renew_tournament_invite(pg_temp.team('a', 'Leões FC')) $$,
  $$ select public.withdraw_tournament_team(pg_temp.team('a', 'Leões FC'), true) $$,
  $$ select public.save_tournament_result((pg_temp.match('a', 1)).id, 1, 0, 0) $$,
  $$ select public.clear_tournament_result((pg_temp.match('a', 1)).id, 0) $$,
  $$ select public.order_level_teams(pg_temp.id('a'), array[pg_temp.team('a', 'Leões FC')]) $$,
  $$ select public.request_tournament(pg_temp.id('a'), 10, true) $$,
  $$ select public.cancel_tournament(pg_temp.id('a'), true) $$,
  $$ select public.delete_tournament(pg_temp.id('a')) $$]) f;
select is(public.my_tournaments(), '[]', 'and it isn''t in their list');
select throws_ok(f, '42501', 'not_manager', 'only for Gestores: ' || substr(f, 15, 40)) from unnest(array[
  $$ select public.manager_tournaments() $$, $$ select public.manager_tournament(pg_temp.id('a')) $$,
  $$ select public.activate_tournament(gen_random_uuid(), pg_temp.id('a'), 10, 0, '') $$, $$ select public.dismiss_tournament_request(gen_random_uuid()) $$,
  $$ select public.refund_tournament(gen_random_uuid(), 0, '') $$, $$ select public.stop_tournament(pg_temp.id('a'), true, '') $$]) f;

-- ---------- invites ----------

select pg_temp.visitor();
select is(public.tournament_page(pg_temp.code('a')), null, 'without an account, an unpublished tournament has no page');
select is(public.tournament_invite(pg_temp.invite('a', 'Leões FC')) - 'code', '{"team": "Leões FC", "state": "draft", "venue": "Pavilhão Novo", "address": "", "accepted": false, "organiser": "Ana", "starts_on": "2037-03-27", "tournament": "Taça da Ana", "entry_cents": null}'::jsonb,
  'an invite shows the tournament''s name, place, first day and organiser');
select is(public.tournament_invite(pg_temp.invite('a', 'Leões FC')) ->> 'code', null, 'and not its page');
select is(public.tournament_invite('NADA'), null, 'a wrong link has nothing');
select throws_ok($$ select public.accept_tournament_invite('NADA', 'Rui') $$, 'P0001', 'tournament_invite_not_found', 'and can''t be accepted');
select throws_ok($$ select public.accept_tournament_invite(pg_temp.invite('a', 'Leões FC'), ' R ') $$, '23514', 'bad_name', 'accepting needs a name');
select throws_ok($$ select public.accept_tournament_invite(pg_temp.invite('a', 'Leões FC'), null) $$, '23514', 'bad_name', 'whatever is sent');
select lives_ok($$ select public.accept_tournament_invite(lower(pg_temp.invite('a', 'Leões FC')), '  Rui   Costa ') $$, 'one tap and a name, without an account');
select is((pg_temp.invited('a', 'Leões FC')).accepted_by, 'Rui Costa', 'it''s written down');
select lives_ok($$ select public.accept_tournament_invite(pg_temp.invite('a', 'Leões FC'), 'Outro') $$, 'saying yes again');
select is((pg_temp.invited('a', 'Leões FC')).accepted_by, 'Rui Costa', 'changes nothing');
select is(public.tournament_invite(pg_temp.invite('a', 'Leões FC')) ->> 'accepted', 'true', 'the link says it was accepted');
select unalike(public.tournament_invite(pg_temp.invite('a', 'Leões FC'))::text, '%Rui%', 'but not by whom');
select throws_ok(f, '42501', null, 'a visitor can''t: ' || substr(f, 15, 40)) from unnest(array[$$ select public.my_tournaments() $$, $$ select public.claim_tournament_team('X') $$,
  $$ select public.add_tournament_teams(pg_temp.id('a'), array['X']) $$, $$ select private.tournament_facts(pg_temp.id('a')) $$, $$ select * from private.tournaments $$]) f;

select pg_temp.act_as(2);
select lives_ok($$ select public.claim_tournament_team(pg_temp.invite('a', 'Leões FC')) $$, 'whoever accepted can keep it in their account, after logging in');
select is((pg_temp.invited('a', 'Leões FC')).user_id, pg_temp.uid(2), 'it''s Bruno''s');
select is((select x ->> 'team' from jsonb_array_elements(public.my_tournaments()) x where x ->> 'id' = pg_temp.id('a')::text), 'Leões FC', 'and it''s in the list');
select throws_ok($$ select public.my_tournament(pg_temp.id('a')) $$, 'P0001', 'tournament_not_found', 'without being able to manage it');
select pg_temp.act_as(3);
select throws_ok($$ select public.claim_tournament_team(pg_temp.invite('a', 'Leões FC')) $$, 'P0001', 'tournament_invite_taken', 'only the first one');
select lives_ok($$ select public.accept_tournament_invite(pg_temp.invite('a', 'Águias'), 'Carla') $$, 'someone logged in accepts');
select is((pg_temp.invited('a', 'Águias')).user_id, pg_temp.uid(3), 'and it''s in their account right away');
select pg_temp.act_as(7);
select lives_ok($$ select public.accept_tournament_invite(pg_temp.invite('a', 'Dragões'), 'Gil') $$, 'a login without a profile can accept too');
select is((pg_temp.invited('a', 'Dragões')).user_id, null, 'without an account to keep it in');
select throws_ok($$ select public.claim_tournament_team(pg_temp.invite('a', 'Dragões')) $$, 'P0001', 'no_profile', 'until there is a profile');

select pg_temp.act_as(1);
select is(pg_temp.mine('a') -> 'invites' -> pg_temp.team('a', 'Leões FC')::text ->> 'accepted_by', 'Rui Costa', 'the organiser sees who accepted');
select set_config('test.old', pg_temp.invite('a', 'Leões FC'), true);
select lives_ok($$ select public.renew_tournament_invite(pg_temp.team('a', 'Leões FC')) $$, 'and can undo it, with a new link');
select is((select format('%s %s', accepted_by, user_id) from pg_temp.invited('a', 'Leões FC')), ' ', 'nobody accepted that one');
select is(public.tournament_invite(current_setting('test.old')), null, 'and the old one stopped working');
select lives_ok($$ select public.confirm_tournament_team(pg_temp.team('a', 'Os Tigres'), true) $$, 'a team that never answers can be confirmed by hand');
select is(pg_temp.mine('a') -> 'invites' -> pg_temp.team('a', 'Os Tigres')::text ->> 'confirmed', 'true', 'which shows');

-- ---------- asking to publish, and the Gestores ----------

select throws_ok($$ select public.request_tournament(pg_temp.id('a'), 10, false) $$, 'P0001', 'no_consent', 'the organiser asks for it to start right away');
select throws_ok($$ select public.request_tournament(pg_temp.id('a'), 34, true) $$, '23514', 'bad_tournament_size', 'at most 32 teams');
select lives_ok($$ select public.request_tournament(pg_temp.id('a'), 4, true) $$, 'and asks');
select is((select format('%s for %s', cents, places) from pg_temp.request('a')), '1000 for 10', '€10, up to 10 teams');
select is(pg_temp.mine('a') ->> 'state', 'asked', 'which shows');
select is((select format('%s %s', user_id, payload ->> 'tournament') from pg_temp.alerts('tournament_requested')), pg_temp.uid(6) || ' Taça da Ana', 'the Gestores get an alert');
select lives_ok($$ select public.request_tournament(pg_temp.id('a'), 9, true) $$, 'asking for the same again');
select is((select count(*) from pg_temp.alerts('tournament_requested')), 1::bigint, 'is one request');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array(select 'X' || n from generate_series(1, 7) n)) $$, 'P0001', 'tournament_full', 'more teams than were asked for need another request');
select lives_ok($$ select public.request_tournament(pg_temp.id('a'), 11, true) $$, 'for 11 teams');
select is((select format('%s for %s', cents, places) from pg_temp.request('a')), '1100 for 12', 'it''s the price of 12');
select lives_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array(select 'X' || n from generate_series(1, 7) n)) $$, 'and there is room for them');

select pg_temp.act_as(6);
select is((select format('%s %s %s %s', x ->> 'name', x ->> 'state', x ->> 'teams', x -> 'request' ->> 'cents') from jsonb_array_elements(public.manager_tournaments()) x where x ->> 'id' = pg_temp.id('a')::text), 'Taça da Ana asked 11 1100', 'a Gestor sees it in the list');
select is((select count(*) from jsonb_array_elements(public.manager_tournaments()) x where x ->> 'state' = 'deleted'), 1::bigint, 'with the ones that were deleted');
select is((select x ->> 'email' from jsonb_array_elements(public.manager_tournaments()) x where x ->> 'id' = pg_temp.id('a')::text), 'm1@test.local', 'and how to reach the organiser');
select throws_ok($$ select public.activate_tournament(gen_random_uuid(), pg_temp.id('a'), 10, 1000, '') $$, '23514', 'bad_tournament_size', 'it can''t be published for fewer teams than it has');
select throws_ok($$ select public.activate_tournament(gen_random_uuid(), pg_temp.id('a'), 12, 1100, '', gen_random_uuid()) $$, 'P0001', 'request_closed', 'or for a request that was settled');
select throws_ok($$ select public.activate_tournament(gen_random_uuid(), pg_temp.id('b3'), null, 1100, '') $$, '23514', 'bad_tournament_size', 'or without saying for how many');
select pg_temp.keep('pay', gen_random_uuid());
select is(public.activate_tournament(pg_temp.id('pay'), pg_temp.id('a'), 12, 1100, ' MB Way ', (pg_temp.request('a')).id), 'done', 'it''s published');
select is(public.activate_tournament(pg_temp.id('pay'), pg_temp.id('a'), 12, 1100, ' MB Way '), 'already', 'sent twice, it counts once');
select is(pg_temp.paid_for('a'), '12 until 2037-08-01', 'for 12 teams, and 6 months');
select is((pg_temp.request('a')).id, null, 'the request is settled');
select is((select format('%s %s', user_id, payload ->> 'last_day') from pg_temp.alerts('tournament_published')), pg_temp.uid(1) || ' 2037-08-01', 'and the organiser gets an alert');
select pg_temp.act_as(6);
select is((select format('%s %s %s %s', x ->> 'action', x ->> 'tournament', x ->> 'places', x ->> 'note') from jsonb_array_elements(public.manager_log()) x), 'tournament_activated Taça da Ana 12 MB Way', 'it''s in the record');
select throws_ok($$ select public.activate_tournament(gen_random_uuid(), pg_temp.id('a'), 12, 0, '') $$, '23514', 'bad_tournament_size', 'publishing it again would do nothing');

-- ---------- the public page ----------

select pg_temp.visitor();
select is(public.tournament_page(pg_temp.code('a')) ->> 'name', 'Taça da Ana', 'anyone with the link sees it');
select is(public.tournament_page(lower(pg_temp.code('a'))) ->> 'state', 'live', 'in small letters too');
select is((select array_agg(k order by k) from jsonb_object_keys(public.tournament_page(pg_temp.code('a'))) k),
  array['address', 'break_minutes', 'code', 'format', 'group_count', 'last_day', 'match_minutes', 'matches', 'name', 'parts', 'podium', 'prizes', 'revision', 'scorers', 'starts_on', 'state', 'table', 'teams', 'through', 'venue'], 'exactly this is public');
select is((select array_agg(distinct k order by k) from jsonb_array_elements(public.tournament_page(pg_temp.code('a')) -> 'teams') x, jsonb_object_keys(x) k), array['group', 'id', 'left', 'name'], 'and this about each team');
select unalike(public.tournament_page(pg_temp.code('a'))::text, '%' || v || '%', 'it never shows ' || what)
  from (values ('who accepted', 'Carla'), ('an email', 'test.local'), ('the organiser''s name', '"Ana"'), ('an invite''s link', pg_temp.invite('a', 'Leões FC'))) x (what, v);
select is(public.tournament_page(pg_temp.code('a'), (public.tournament_page(pg_temp.code('a')) ->> 'revision')::int), '{"same": true}', 'an open page asks whether there''s anything new, and there isn''t');
select is(public.tournament_invite(pg_temp.invite('a', 'Leões FC')) ->> 'code', pg_temp.code('a'), 'an invite now leads to the page');
select pg_temp.act_as(1);
select set_config('test.revision', pg_temp.mine('a') ->> 'revision', true);
select lives_ok($$ select pg_temp.result('a', 1, 2, 1) $$, 'the organiser writes a result');
select pg_temp.visitor();
select is((select format('%s-%s', x ->> 'home_goals', x ->> 'away_goals') from jsonb_array_elements(public.tournament_page(pg_temp.code('a'), current_setting('test.revision')::int) -> 'matches') x where x ->> 'number' = '1'), '2-1', 'and an open page gets it');

-- ---------- once it's published ----------

select pg_temp.act_as(1);
select throws_ok(f, 'P0001', 'tournament_started', 'after the first result, not any more: ' || substr(f, 15, 40)) from unnest(array[
  $$ select public.add_tournament_teams(pg_temp.id('a'), array['Tarde']) $$, $$ select public.remove_tournament_team(pg_temp.team('a', 'X1')) $$,
  $$ select public.swap_tournament_teams(pg_temp.id('a'), pg_temp.team('a', 'X1'), pg_temp.team('a', 'X2')) $$,
  $$ select public.plan_tournament(pg_temp.id('a'), 'league', 1, 2, 2, true, '2037-03-27', '10:00', '11:00', false, 1, 25, 5, true) $$,
  $$ select public.update_tournament(pg_temp.id('a'), 'Taça da Ana', 'Pavilhão Novo', '', '2037-03-28') $$]) f;
select lives_ok($$ select public.update_tournament(pg_temp.id('a'), 'Taça da Ana', 'Pavilhão Velho', '', '2037-03-27') $$, 'the name and the place can always change');
select throws_ok($$ select public.request_tournament(pg_temp.id('a'), 16, true) $$, 'P0001', 'tournament_started', 'nor asks for places no team could take');
select throws_ok($$ select pg_temp.publish('a', 16, 200) $$, 'P0001', 'tournament_started', 'nor does a Gestor give them');
select lives_ok($$ select public.clear_tournament_result((pg_temp.match('a', 1)).id, (pg_temp.match('a', 1)).version) $$, 'without results again');
select lives_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['Tarde']) $$, 'there''s room for the 12th team');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['Mais Tarde']) $$, 'P0001', 'tournament_full', 'and not for the 13th');
select throws_ok($$ select public.request_tournament(pg_temp.id('a'), 12, true) $$, '23514', 'bad_tournament_size', 'asking for what it already has isn''t a request');
select lives_ok($$ select public.request_tournament(pg_temp.id('a'), 16, true) $$, 'the organiser asks for more');
select is((select format('%s for %s', cents, places) from pg_temp.request('a')), '200 for 16', 'and pays the difference');
select is(pg_temp.mine('a') ->> 'state', 'live', 'the page stays up meanwhile');
select throws_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['Mais Tarde']) $$, 'P0001', 'tournament_full', 'the places come when it''s paid');
select pg_temp.time_is('2037-03-01');
select is(pg_temp.publish('a', 16, 200), 'done', 'then there are 16');
select is(pg_temp.paid_for('a'), '16 until 2037-08-01', 'places, until the same day as before');
select lives_ok($$ select public.add_tournament_teams(pg_temp.id('a'), array['Mais Tarde']) $$, 'and room for more teams');
select throws_ok($$ select public.delete_tournament(pg_temp.id('a')) $$, 'P0001', 'tournament_published', 'a published tournament can''t be deleted');
select throws_ok($$ select public.move_tournament_match((pg_temp.match('a', 1)).id, '2037-08-02', '10:00', 1) $$, 'P0001', 'tournament_too_long', 'and no match goes past its last day');
select lives_ok($$ select public.cancel_tournament(pg_temp.id('a'), true) $$, 'it can be cancelled');
select is(public.tournament_page(pg_temp.code('a')) ->> 'state', 'cancelled', 'and the page stays up to say so') from (select pg_temp.visitor()) x;
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.result('a', 1, 1, 0) $$, 'P0001', 'tournament_closed', 'nothing can be written');
select lives_ok($$ select public.cancel_tournament(pg_temp.id('a'), false) $$, 'until it''s on again');
select throws_ok($$ select public.accept_tournament_invite(pg_temp.invite('b1', 'X'), 'Rui') $$, 'P0001', 'tournament_invite_not_found', 'no team, no invite');

-- Off the air.
select pg_temp.act_as(6);
select lives_ok($$ select public.stop_tournament(pg_temp.id('a'), true, 'engano') $$, 'a Gestor takes it off the air');
select pg_temp.visitor();
select is(public.tournament_page(pg_temp.code('a')), null, 'and there''s no page');
select throws_ok($$ select public.accept_tournament_invite(pg_temp.invite('a', 'Os Tigres'), 'Rui') $$, 'P0001', 'tournament_closed', 'and no invites');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.result('a', 1, 1, 0) $$, 'P0001', 'tournament_closed', 'the organiser can''t write');
select throws_ok($$ select public.cancel_tournament(pg_temp.id('a'), true) $$, 'P0001', 'tournament_closed', 'or bring it back');
select pg_temp.act_as(6);
select lives_ok($$ select public.stop_tournament(pg_temp.id('a'), false, '') $$, 'the Gestor can');
select is((select string_agg(x ->> 'action', ' ' order by x ->> 'at', x ->> 'action') from jsonb_array_elements(public.manager_tournament(pg_temp.id('a')) -> 'log') x where x ->> 'action' like '%stop%' or x ->> 'action' like '%resum%'), 'tournament_resumed tournament_stopped', 'and both are in the record');
select lives_ok($$ select public.stop_tournament(pg_temp.id('a'), true, '') $$, 'off again');
select lives_ok($$ select public.refund_tournament(pg_temp.id('pay'), 1100, 'devolvido') $$, 'the money went back');
select throws_ok($$ select public.refund_tournament(pg_temp.id('pay'), 1, '') $$, 'P0001', 'payment_refunded', 'only once');
select throws_ok($$ select public.refund_tournament(gen_random_uuid(), 1, '') $$, 'P0001', 'payment_not_found', 'and it has to exist');
select is(public.manager_tournament(pg_temp.id('a')) ->> 'cents', '200', 'what''s left is what was paid for more teams');
select pg_temp.time_is('2037-03-10');
select is(pg_temp.publish('a', 16, 1300), 'done', 'paid again after all');
select is((select format('%s %s', x ->> 'state', x ->> 'last_day') from pg_temp.mine('a') x), 'live 2037-09-10', 'it''s back, with 6 new months');

-- After the 6 months.
select pg_temp.result('a', 1, 1, 0);
select pg_temp.time_is('2037-09-10', '23:30');
select lives_ok($$ select pg_temp.result('a', 2, 1, 0) $$, 'on the last day, results can still be written');
select pg_temp.time_is('2037-09-11', '00:00');
select throws_ok($$ select pg_temp.result('a', 3, 1, 0) $$, 'P0001', 'tournament_closed', 'and then not any more');
select is(public.tournament_page(pg_temp.code('a')) ->> 'state', 'ended', 'the page stays up to be read');

-- A tournament that can't fit in what's paid for is refused before anyone pays.
select pg_temp.time_is('2037-02-01');
select pg_temp.keep('tarde', public.create_tournament('Longe', 'Pavilhão', '', '2037-07-20', 'league', false));
select public.add_tournament_teams(pg_temp.id('tarde'), array['A1', 'B1', 'C1', 'D1']);
select public.plan_tournament(pg_temp.id('tarde'), 'league', 1, 2, 2, true, '2037-07-20', '21:00', '21:00', true, 2, 40, 5, true);
select throws_ok($$ select public.request_tournament(pg_temp.id('tarde'), 10, true) $$, 'P0001', 'tournament_too_long', 'its last match is after the 6 months');
select throws_ok($$ select pg_temp.publish('tarde') $$, 'P0001', 'tournament_too_long', 'a Gestor can''t publish it either');
select pg_temp.act_as(1);
select pg_temp.time_is('2037-02-15');
select lives_ok($$ select public.request_tournament(pg_temp.id('tarde'), 10, true) $$, 'two weeks later it fits');
select pg_temp.act_as(6);
select lives_ok($$ select public.dismiss_tournament_request((pg_temp.request('tarde')).id) $$, 'a request can come to nothing');
select throws_ok($$ select public.dismiss_tournament_request(gen_random_uuid()) $$, 'P0001', 'request_closed', 'once');
select pg_temp.act_as(1);
select public.request_tournament(pg_temp.id('tarde'), n, true) from unnest(array[10, 12, 14]) n;
select lives_ok($$ select public.request_tournament(pg_temp.id('tarde'), 16, true) $$, 'the organiser can ask again');
select throws_ok($$ select public.request_tournament(pg_temp.id('tarde'), 18, true) $$, 'P0001', 'too_many_requests', 'up to 5 times a day');

-- What's left of one that was deleted, and of an organiser who closed their account.
select public.accept_tournament_invite(pg_temp.invite('tarde', 'A1'), 'Zeferino');
select lives_ok($$ select public.delete_tournament(pg_temp.id('tarde')) $$, 'deleted before publishing');
select is((pg_temp.request('tarde')).id, null, 'with its request');
select throws_ok($$ select pg_temp.mine('tarde') $$, 'P0001', 'tournament_not_found', 'it''s gone for the organiser');
select is(public.tournament_invite(pg_temp.invite('tarde', 'A1')), null, 'and so are the invites');
select pg_temp.act_as(6);
select is((select format('%s %s', x ->> 'state', x ->> 'team_names') from public.manager_tournament(pg_temp.id('tarde')) x), 'deleted ["A1", "B1", "C1", "D1"]', 'a Gestor still sees it');
select is((pg_temp.invited('tarde', 'A1')).accepted_by, null, 'without who had accepted');
select throws_ok($$ select public.activate_tournament(gen_random_uuid(), pg_temp.id('tarde'), 10, 1000, '') $$, 'P0001', 'tournament_not_found', 'and can''t publish it');
select pg_temp.act_as_owner();
delete from auth.users where id = pg_temp.uid(1);
select pg_temp.act_as(6);
select is((select format('%s %s|%s', x ->> 'name', x ->> 'organiser', x ->> 'email') from public.manager_tournament(pg_temp.id('a')) x), 'Taça da Ana Ana|', 'when the organiser''s account closes, the record keeps the name and not the email');
select pg_temp.visitor();
select is(public.tournament_page(pg_temp.code('a')) ->> 'name', 'Taça da Ana', 'and the page stays');

-- ---------- the numbers ----------

select pg_temp.act_as(6);
select pg_temp.time_is('2037-02-15', '13:00');
select is((select format('%s %s', x -> 'tournaments' ->> 'total', x -> 'published' ->> 'total') from (select public.manager_stats() -> 'totals' as x) y), '6 1', 'how many were created and published');
select pg_temp.time_is('2037-03-11');
select is((select format('%s %s', x -> 'tournament_money' ->> 'total', x -> 'tournament_refunded' ->> 'total') from (select public.manager_stats() -> 'totals' as x) y), '2600 1100', 'and the money, apart from the plans');
select is((select x -> 'by_hand' from (select public.manager_stats() -> 'totals' as x) y), null, 'which have none');

-- ---------- alerts ----------

select pg_temp.act_as_owner();
select pg_temp.clean();
select pg_temp.time_is('2037-02-01');
select pg_temp.act_as(2);
select pg_temp.keep('c', public.create_tournament('Taça do Bruno', 'Pavilhão', '', '2037-02-07', 'league', true));
select public.add_tournament_teams(pg_temp.id('c'), array['A1', 'B1', 'C1']);
select public.request_tournament(pg_temp.id('c'), 10, true);
select is(pg_temp.sent(), 'tournament_requested m6@test.local', 'the request goes to the Gestor by email');
select pg_temp.time_is('2037-02-01', '12:10');
select pg_temp.act_as(2);
select public.request_tournament(pg_temp.id('c'), 12, true);
select is(pg_temp.publish('c', 12, 1100), 'done', 'it''s activated before that alert left');
select is(pg_temp.sent(), 'tournament_published m2@test.local', 'so only the organiser''s goes');
select pg_temp.act_as(2);
select lives_ok($$ select public.read_tournament_notifications(pg_temp.id('c')) $$, 'opening the tournament');
select ok((select bool_and(read_at is not null) from pg_temp.alerts('tournament_published')), 'reads its alerts');

select * from finish();
rollback;
