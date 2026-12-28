-- Finding an opponent: being open to challenges, searching, asking several teams, blocking and phone numbers (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(199);

-- On this computer there may be teams, alerts and a sender already (seed.sql). These tests start without any.
delete from public.teams;
delete from public.notifications;
delete from private.player_searches;
delete from vault.secrets where name in ('notifications_url', 'vapid_public', 'vapid_private');
update private.billing set launch_at = null;

-- Quintas FC looks for an opponent: Ana is admin, Bruno is captain, Carla is a member.
-- Os Outros: Eva is admin, Fábio is captain, Gil is a member. The rest have one team each.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'o' || n || '@test.local' from generate_series(1, 20) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo', 'Inês', 'João', 'Kika', 'Luís', 'Marta', 'Nuno', 'Olga', 'Paulo', 'Rita', 'Sara', 'Tiago', 'Vera'])[n], 'mid'
  from generate_series(1, 20) n;

create function pg_temp.uid(n int) returns uuid language sql as
  $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
create function pg_temp.day(days int) returns date language sql stable as $$ select (now() at time zone 'Europe/Lisbon')::date + days $$;
create function pg_temp.at(days int, clock time) returns timestamptz language sql stable as $$ select (pg_temp.day(days) + clock) at time zone 'Europe/Lisbon' $$;
/* The weekday `days` from today: 0 = Monday. */
create function pg_temp.weekday(days int) returns int language sql stable as $$ select extract(isodow from pg_temp.day(days))::int - 1 $$;

create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(days int, clock time) returns void language sql as $$ select set_config('test.now', pg_temp.at(days, clock)::text, true) $$;

/* A match `days` from today at 21:00, without an opponent, €25 for each team. */
create function pg_temp.book(days int, opponent text default '', team text default 'home', clock time default '21:00', venue text default 'Campo do Bairro', opponent_id uuid default null)
  returns uuid language sql as
  $$ select public.create_match(pg_temp.id(team), pg_temp.day(days), clock, 60, venue, 'Rua A, Lisboa', 5, 2500, 24, opponent, opponent_id) $$;
create function pg_temp.edit(event text, days int, clock time, opponent text, opponent_id uuid default null) returns text language sql as
  $$ select public.update_match(pg_temp.id(event), pg_temp.day(days), clock, 60, 'Campo do Bairro', 'Rua A, Lisboa', 5, 2500, 24, opponent, opponent_id) $$;
create function pg_temp.code(event text) returns text language sql security definer as
  $$ select m.code from private.matches m join public.events e on e.match_id = m.id where e.id = pg_temp.id(event) $$;
create function pg_temp.preview(event text) returns jsonb language sql as $$ select public.challenge_preview(pg_temp.code(event)) $$;
create function pg_temp.accept(event text, team text) returns uuid language sql as
  $$ select public.accept_challenge(pg_temp.code(event), pg_temp.id(team), coalesce(pg_temp.preview(event) ->> 'terms', '')) $$;
create function pg_temp.seen(event text) returns jsonb language sql as $$ select match from public.event_matches(p_event_id => pg_temp.id(event)) $$;
/* The teams the search shows, nearest first: "Os Outros 5, Domingueiros 20". */
create function pg_temp.found(event text) returns text language sql as
  $$ select coalesce(string_agg(name || ' ' || up_to_km, ', ' order by up_to_km, name), '') from public.find_opponents(pg_temp.id(event)) $$;
create function pg_temp.ask(event text, variadic teams text[]) returns int language sql as
  $$ select public.challenge_teams(pg_temp.id(event), array(select pg_temp.id(t) from unnest(teams) t)) $$;
/* What became of each team that was asked: "Os Outros pending". */
create function pg_temp.asked(event text) returns text language sql security definer as $$
  select coalesce(string_agg(t.name || ' ' || i.status, ', ' order by t.name), '') from private.match_invites i
  join public.teams t on t.id = i.team_id join public.events e on e.match_id = i.match_id where e.id = pg_temp.id(event) $$;
/* Who has an alert of this type, and in which team: "Eva/Os Outros". */
create function pg_temp.told(kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name || '/' || t.name, ' ' order by p.display_name, t.name), '') from public.notifications n
  join public.profiles p on p.id = n.user_id join public.teams t on t.id = n.team_id where n.type = kind $$;
create function pg_temp.payload(kind text, team text) returns jsonb language sql security definer as
  $$ select payload from public.notifications where type = kind and team_id = pg_temp.id(team) limit 1 $$;
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.sent() returns void language sql security definer as $$ update private.notification_queue set done_at = private.clock(), outcome = 'push' $$;
/* The alerts the sender gets when it asks now. */
create function pg_temp.claimed() returns text language plpgsql security definer as $$
begin
  perform private.claim_notifications(private.secret('notifications_key'));
  return (select coalesce(string_agg(n.type || '/' || (n.payload ->> 'team'), ' ' order by n.type, n.payload ->> 'team'), '') from public.notifications n
    join private.notification_queue q on q.notification_id = n.id where q.done_at is not null or q.leased_until is not null);
end $$;
/* Puts a team's area `km` north of the pitch and opens it, any day. */
create function pg_temp.open_at(team text, km numeric, max_km int default 20, days int[] default '{0,1,2,3,4,5,6}', level text default 'medium') returns void language sql as $$
  select public.save_open_area(pg_temp.id(team), 'Zona', round(38.75 + km / 111.2, 2), -9.15);
  select public.save_open_team(pg_temp.id(team), true, level, max_km, days, true) $$;
create function pg_temp.forget_searches() returns void language sql security definer as $$ delete from private.player_searches $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('home', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(2, 3) n;
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('home'), pg_temp.uid(2));
select pg_temp.act_as(5);
select pg_temp.keep('away', public.create_team('Os Outros', 'Loures'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(6, 7) n;
select pg_temp.act_as(5);
select public.set_captain(pg_temp.id('away'), pg_temp.uid(6));
select pg_temp.act_as(8 + n), pg_temp.keep('t' || n, public.create_team((array['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta'])[n], 'Sintra')) from generate_series(1, 6) n;

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('private', t, r, array[]::text[], t || ' is closed to ' || r)
  from unnest(array['open_teams', 'match_invites', 'blocked_teams', 'staff_phones']) t, unnest(array['anon', 'authenticated', 'service_role']) r;
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
       and p.proname <> all (array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) $$,
  'logged-out visitors can''t call any of our functions, besides the tournaments'' public ones');
select is_empty(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')
       and p.proname not in ('my_team_ids', 'my_staff_team_ids', 'my_teammate_ids')
       and not exists (select 1 from pg_proc w join pg_namespace wn on wn.oid = w.pronamespace where wn.nspname = 'public' and w.proname = p.proname) $$,
  'nor can the app call the helpers behind them');
select is_empty(
  $$ select proname::text from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosrc ~ 'invited_team_id|m\.declined' $$,
  'nothing still uses the columns that are gone');

-- ---------- being open to challenges ----------
select pg_temp.act_as(7);
select throws_ok($$ select public.open_team_settings(pg_temp.id('away')) $$, '42501', 'not_staff', 'a plain member can''t see the settings');
select throws_ok($$ select public.save_open_area(pg_temp.id('away'), 'Loures', 38.83, -9.17) $$, '42501', 'not_staff', 'or change the area');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), false, 'casual', 10, '{0}') $$, '42501', 'not_staff', 'or the rest');
select throws_ok($$ select public.forget_open_area(pg_temp.id('away')) $$, '42501', 'not_staff', 'or erase it');
select pg_temp.act_as(1);
select throws_ok($$ select public.open_team_settings(pg_temp.id('away')) $$, '42501', 'not_staff', 'and neither can another team''s admin');
select pg_temp.act_as(6);
select is(public.open_team_settings(pg_temp.id('away')),
  '{"team": "Os Outros", "area": null, "lat": null, "lon": null, "level": null, "adult": false, "open": false, "max_km": 10, "days": [0,1,2,3,4,5,6], "phone": null, "blocked": []}'::jsonb,
  'a team starts closed');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'casual', 10, '{0,1,2,3,4,5,6}', true) $$, 'P0001', 'no_area', 'it can''t open without an area');
select lives_ok($$ select public.save_open_area(pg_temp.id('away'), ' Loures ', 38.8349, -9.1666) $$, 'the captain marks it');
select is(public.open_team_settings(pg_temp.id('away')) - 'days' - 'blocked', '{"team": "Os Outros", "area": "Loures", "lat": 38.83, "lon": -9.17, "level": null, "adult": false, "open": false, "max_km": 10, "phone": null}'::jsonb,
  'and only about 1 km of it is kept');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'casual', 10, '{0}', false) $$, 'P0001', 'adults_only', 'nor without saying everyone is an adult');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, null, 10, '{0}', true) $$, '23514', null, 'nor without a level');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'pro', 10, '{0}', true) $$, '23514', null, 'which is one of three');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'casual', 50, '{0}', true) $$, '23514', null, 'as is the distance');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'casual', 10, '{}', true) $$, '23514', null, 'and at least one day');
select lives_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'casual', 10, '{3,1,1}', true) $$, 'with all that it opens');
select is(public.open_team_settings(pg_temp.id('away')) ->> 'days', '[1, 3]', 'the days are kept in order');
select lives_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'medium', 20, '{0,1,2,3,4,5,6}') $$, 'changing it while open doesn''t ask again');
select lives_ok($$ select public.save_open_team(pg_temp.id('away'), false, 'medium', 20, '{0,1,2,3,4,5,6}') $$, 'it closes');
select throws_ok($$ select public.save_open_team(pg_temp.id('away'), true, 'medium', 20, '{0,1,2,3,4,5,6}') $$, 'P0001', 'adults_only', 'and opening again asks again');
select public.save_open_team(pg_temp.id('away'), true, 'medium', 20, '{0,1,2,3,4,5,6}', true);
select lives_ok($$ select public.forget_open_area(pg_temp.id('away')) $$, 'erasing the area');
select is((public.open_team_settings(pg_temp.id('away')) ->> 'open') || ' ' || coalesce(public.open_team_settings(pg_temp.id('away')) ->> 'lat', 'none'), 'false none', 'closes it and keeps nothing');

-- ---------- a match without an opponent ----------
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.keep('g', pg_temp.book(5)) $$, 'a match can be booked before knowing who it''s against');
select is(pg_temp.seen('g') - 'code', '{"opponent": null, "linked": false, "city": null, "captain": null, "invited": null, "declined": false}'::jsonb, 'it says so');
select pg_temp.act_as(3);
select is((select payload -> 'opponent' from public.notifications where type = 'event_created'), 'null'::jsonb, 'and so does the players'' alert');
select pg_temp.act_as(1);
select is(pg_temp.edit('g', 5, '21:00', 'Vizinhos'), 'saved', 'a name can be written later');
select is(pg_temp.seen('g') ->> 'opponent', 'Vizinhos', 'and shows');
select is(pg_temp.edit('g', 5, '21:00', ''), 'saved', 'or taken away');
select is(pg_temp.seen('g') -> 'opponent', 'null'::jsonb, 'again');

-- ---------- searching ----------
select throws_ok($$ select pg_temp.found('g') $$, 'P0001', 'team_not_ready', 'the team says its level and that everyone is an adult first');
select lives_ok($$ select public.save_open_team(pg_temp.id('home'), false, 'casual', 10, '{0,1,2,3,4,5,6}', true) $$, 'which doesn''t open it to challenges');
select throws_ok($$ select pg_temp.found('g') $$, 'P0001', 'pitch_not_marked', 'and the pitch has to be on the map');
select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id('g')), 38.75, -9.15);
select is(pg_temp.found('g'), '', 'nobody is open yet');
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.found('g') $$, '42501', 'not_staff', 'a plain member can''t search');
select throws_ok($$ select pg_temp.ask('g', 'away') $$, '42501', 'not_staff', 'or challenge');
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.found('g') $$, '42501', 'not_staff', 'nor can someone from another team');
select pg_temp.open_at('away', 3);
select pg_temp.act_as(9), pg_temp.open_at('t1', 7);
select pg_temp.act_as(10), pg_temp.open_at('t2', 19);
select pg_temp.act_as(11), pg_temp.open_at('t3', 22);
select pg_temp.act_as(12), pg_temp.open_at('t4', 7, 5);
select pg_temp.act_as(13), pg_temp.open_at('t5', 3, days => array[pg_temp.weekday(6)]);
select pg_temp.act_as(2);
select is(pg_temp.found('g'), 'Os Outros 5, Alfa 10, Beta 20', 'the captain finds who is near enough for both, and plays that day');
select results_eq($$ select name, city, level, matches, up_to_km from public.find_opponents(pg_temp.id('g')) limit 1 $$, $$ values ('Os Outros'::text, 'Loures'::text, 'medium'::text, 0, 5) $$,
  'with the city, the level, the matches played and a rough distance');

-- One reason at a time not to be found.
select pg_temp.act_as(5);
select pg_temp.keep('busy', pg_temp.book(5, 'Outros', 'away', '21:30', 'Campo Dois'));
select pg_temp.act_as(2);
select is(pg_temp.found('g'), 'Alfa 10, Beta 20', 'a team with a game at that time isn''t shown');
select pg_temp.act_as(5);
select public.set_event_cancelled(pg_temp.id('busy'), true);
select pg_temp.act_as(2);
select is(pg_temp.found('g'), 'Os Outros 5, Alfa 10, Beta 20', 'until it''s cancelled');
select pg_temp.act_as(5);
select public.save_open_team(pg_temp.id('away'), false, 'medium', 20, '{0,1,2,3,4,5,6}');
select pg_temp.act_as(2);
select is(pg_temp.found('g'), 'Alfa 10, Beta 20', 'nor is one that switched it off');
select pg_temp.act_as(5), pg_temp.open_at('away', 3);
reset role;
insert into private.team_billing (team_id, testing) values (pg_temp.id('t1'), true) on conflict (team_id) do update set testing = true;
update public.teams set trial_ends_at = now() - interval '30 days' where id = pg_temp.id('t1');
select pg_temp.act_as(2);
select is(pg_temp.found('g'), 'Os Outros 5, Beta 20', 'nor a paused one');
reset role;
update private.team_billing set testing = false where team_id = pg_temp.id('t1');
select pg_temp.act_as(9);
select pg_temp.keep('extra', public.create_team('Alfa B', 'Sintra'));
select pg_temp.open_at('extra', 1);
select pg_temp.keep('gx', pg_temp.book(5, team => 'extra', venue => 'Campo Alfa'));
select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id('gx')), 38.75, -9.15);
select is(pg_temp.found('gx'), 'Os Outros 5, Beta 20', 'nor another team of whoever is looking');
select public.leave_team(pg_temp.id('extra'));

-- The number of places someone can look around is shared with finding players.
select pg_temp.act_as(2);
select pg_temp.forget_searches();
select lives_ok($$ select pg_temp.found('g'), pg_temp.found('g') $$, 'the same pitch counts once');
select pg_temp.keep('w' || n, pg_temp.book(6 + n, venue => 'Campo ' || n)) from generate_series(1, 5) n;
select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id('w' || n)), 38.5 + n / 100.0, -9.15) from generate_series(1, 5) n;
select lives_ok($$ select pg_temp.found('w' || n) from generate_series(1, 3) n $$, 'four pitches');
select lives_ok($$ select * from public.find_players(pg_temp.id('w4'), 10) $$, 'and a fifth, looking for players');
select throws_ok($$ select pg_temp.found('w5') $$, 'P0001', 'too_many_searches', 'make the 5 a week');
select throws_ok($$ select * from public.find_players(pg_temp.id('w5'), 10) $$, 'P0001', 'too_many_searches', 'for both');
select pg_temp.time_is(7, '12:01');
select lives_ok($$ select pg_temp.found('w2') $$, 'and next week starts again');
select pg_temp.time_is(0, '12:00');
select pg_temp.forget_searches();
-- Moving one pitch's mark around would narrow a team down to its area, so each place counts, not each pitch.
create function pg_temp.mark(event text, lat numeric) returns void language sql as
  $$ select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id(event)), lat, -9.15) $$;
select lives_ok($$ select pg_temp.mark('w1', 38.6 + n * 0.02), pg_temp.found('w1') from generate_series(1, 5) n $$, 'the same pitch marked in five places');
select pg_temp.mark('w1', 38.8);
select throws_ok($$ select pg_temp.found('w1') $$, 'P0001', 'too_many_searches', 'can''t be moved to a sixth');
select pg_temp.forget_searches();

-- ---------- challenging several ----------
select pg_temp.clear();
select is(pg_temp.ask('g', 'away', 't1', 't2'), 3, 'three teams at once');
select is(pg_temp.told('match_challenged'), 'Eva/Os Outros Fábio/Os Outros Inês/Alfa João/Beta', 'each one''s captain and admin are told');
select is(pg_temp.payload('match_challenged', 'away') - 'starts_at' - 'code', '{"team": "Os Outros", "opponent": "Quintas FC", "kind": "game", "venue": "Campo do Bairro"}'::jsonb, 'about their own team');
select is(pg_temp.payload('match_challenged', 't1') ->> 'team', 'Alfa', 'and so are the others');
select is(pg_temp.seen('g') -> 'teams' -> 0 ->> 'status', 'pending', 'whoever challenged sees them waiting');
select is(jsonb_array_length(pg_temp.seen('g') -> 'teams'), 3, 'all three');
select is(pg_temp.seen('g') -> 'invited', 'null'::jsonb, 'as teams that were found, not picked');
select is(pg_temp.found('g'), '', 'and they aren''t found again');
select throws_ok($$ select pg_temp.ask('g', 'away') $$, 'P0001', 'team_unavailable', 'or asked twice');
select throws_ok($$ select pg_temp.ask('g', 't3') $$, 'P0001', 'team_unavailable', 'and one the search doesn''t show can''t be asked');
select pg_temp.act_as(3);
select ok(not pg_temp.seen('g') ? 'teams' and not pg_temp.seen('g') ? 'code', 'the players don''t see who was asked');

-- What a challenged team sees.
select pg_temp.act_as(5);
select is(pg_temp.preview('g') - 'terms' - 'starts_at' - 'ends_at' - 'teams',
  '{"state": "open", "team": "Quintas FC", "city": "Lisboa", "captain": null, "venue": "Campo do Bairro", "address": "Rua A, Lisboa", "cost_cents": 2500, "plays_elsewhere": true, "level": "casual", "matches": 0}'::jsonb,
  'they see the team, its level and its matches, and nobody''s name');
select is((pg_temp.preview('g') -> 'teams' -> 0) - 'id', '{"name": "Os Outros", "invited": true, "up_to_km": 5}'::jsonb, 'and how far the pitch is from them');
select is((select string_agg(opponent, ' ') from public.my_challenges()), 'Quintas FC', 'it''s on their screen');
select pg_temp.act_as(10);
select is(pg_temp.preview('g') -> 'teams' -> 0 ->> 'up_to_km', '20', 'each one sees its own distance');
select pg_temp.act_as(14);
select ok(not (pg_temp.preview('g') -> 'teams' -> 0) ? 'up_to_km' and pg_temp.preview('g') ->> 'captain' is null, 'someone who only has the link sees no distance, and no name');

-- Up to 5 waiting.
select pg_temp.act_as(12), pg_temp.open_at('t4', 1);
select pg_temp.act_as(13), pg_temp.open_at('t5', 1);
select pg_temp.act_as(14), pg_temp.open_at('t6', 1);
select pg_temp.act_as(1);
select is(pg_temp.ask('g', 't4', 't5', 't6'), 2, 'only 5 can be waiting: the rest are skipped');
select throws_ok($$ select pg_temp.ask('g', 't6') $$, 'P0001', 'too_many_asked', 'and a sixth is refused');
select is(pg_temp.asked('g'), 'Alfa pending, Beta pending, Delta pending, Epsilon pending, Os Outros pending', 'five it is');

-- Taking one back.
select pg_temp.act_as(3);
select throws_ok($$ select public.withdraw_challenge(pg_temp.id('g'), pg_temp.id('t5')) $$, '42501', 'not_staff', 'a plain member can''t take one back');
select pg_temp.act_as(1);
select lives_ok($$ select public.withdraw_challenge(pg_temp.id('g'), pg_temp.id('t5')) $$, 'the admin can');
select is(pg_temp.payload('match_challenged', 't5'), null, 'its alert goes away');
select is(jsonb_array_length(pg_temp.seen('g') -> 'teams'), 4, 'and it leaves the list');
select pg_temp.act_as(13);
select is(pg_temp.preview('g'), '{"state": "withdrawn"}'::jsonb, 'whoever kept the link sees it was taken back');
select throws_ok($$ select pg_temp.accept('g', 't5') $$, 'P0001', 'challenge_withdrawn', 'and can''t accept');
select is_empty($$ select * from public.my_challenges() $$, 'nor is it on their screen');
select pg_temp.act_as(1);
select is(pg_temp.ask('g', 't5'), 1, 'but it can be asked again');
select public.withdraw_challenge(pg_temp.id('g'), pg_temp.id('t5'));

-- Saying no.
select pg_temp.clear();
select pg_temp.act_as(12);
select lives_ok($$ select public.decline_challenge(pg_temp.code('g'), pg_temp.id('t4')) $$, 'one says no');
select throws_ok($$ select public.decline_challenge(pg_temp.code('g'), pg_temp.id('t4')) $$, 'P0001', 'challenge_not_found', 'only once');
select is(pg_temp.told('match_declined'), '', 'while others may still accept, nobody is bothered');
select pg_temp.act_as(1);
select is(pg_temp.asked('g'), 'Alfa pending, Beta pending, Delta declined, Epsilon withdrawn, Os Outros pending', 'but it shows');
select ok(pg_temp.found('g') not like '%Delta%', 'and it isn''t offered the same match again');
select is(pg_temp.found('g'), 'Epsilon 5, Zeta 5', 'only the others');

-- A new day while they think about it.
select set_config('test.terms', pg_temp.preview('g') ->> 'terms', true);
select is(pg_temp.edit('g', 5, '20:00', ''), 'saved', 'the time can still change');
select is(pg_temp.asked('g'), 'Alfa pending, Beta pending, Delta declined, Epsilon withdrawn, Os Outros pending', 'and the challenges stay');
select pg_temp.act_as(9);
select throws_ok($$ select public.accept_challenge(pg_temp.code('g'), pg_temp.id('t1'), current_setting('test.terms')) $$, 'P0001', 'match_changed', 'a yes to the old time doesn''t count');

-- ---------- the first to accept ----------
select pg_temp.act_as(1);
select pg_temp.clear();
select public.withdraw_challenge(pg_temp.id('g'), pg_temp.id(t)) from unnest(array['away', 't1', 't2']) t;
select is(pg_temp.ask('g', 'away', 't1', 't2', 't6'), 4, 'four teams again');
-- Fábio's phone already got it, Inês read it in the app before that, and João's is still waiting.
reset role;
update private.notification_queue q set done_at = private.clock(), outcome = 'push' from public.notifications n where n.id = q.notification_id and n.user_id = pg_temp.uid(6);
update public.notifications set read_at = now() where user_id = pg_temp.uid(9);
select pg_temp.act_as(14);
select lives_ok($$ select pg_temp.keep('g6', pg_temp.accept('g', 't6')) $$, 'one accepts');
select is(pg_temp.asked('g'), 'Alfa taken, Beta taken, Delta declined, Epsilon withdrawn, Os Outros taken, Zeta accepted', 'the match is theirs');
select is(pg_temp.told('challenge_taken'), 'Fábio/Os Outros Inês/Alfa', 'whoever knew about it is told it''s taken');
select is(pg_temp.told('match_challenged'), 'Nuno/Zeta', 'and the challenge leaves everyone else''s alerts');
select is(pg_temp.payload('challenge_taken', 'away') - 'starts_at' - 'code', '{"team": "Os Outros", "opponent": "Quintas FC", "kind": "game", "venue": "Campo do Bairro"}'::jsonb, 'with their own team and who it was');
select is(pg_temp.told('match_accepted'), 'Ana/Quintas FC Bruno/Quintas FC', 'whoever challenged is told');
select pg_temp.act_as(9);
select is(pg_temp.preview('g'), '{"state": "taken"}'::jsonb, 'the link says so too');
select throws_ok($$ select public.accept_challenge(pg_temp.code('g'), pg_temp.id('t1'), 'x') $$, 'P0001', 'challenge_taken', 'and nobody else can accept');
select is_empty($$ select * from public.my_challenges() $$, 'it left their screen');
select pg_temp.act_as(1);
select is(pg_temp.seen('g') - 'change', '{"opponent": "Zeta", "linked": true, "city": "Sintra", "captain": "Nuno", "going": 0}'::jsonb, 'now each one sees the other, captain included');
select throws_ok($$ select pg_temp.found('g') $$, 'P0001', 'challenge_taken', 'there''s nothing left to look for');
select throws_ok($$ select pg_temp.ask('g', 't1') $$, 'P0001', 'challenge_taken', 'or anyone to ask');
select throws_ok($$ select public.withdraw_challenge(pg_temp.id('g'), pg_temp.id('t6')) $$, 'P0001', 'match_changed', 'and an accepted one can''t be taken back');
reset role;
select is(private.matches_played(pg_temp.id('t6')), 0, 'a match that wasn''t played yet doesn''t count');
select pg_temp.time_is(6, '12:00');
select is(private.matches_played(pg_temp.id('t6')), 1, 'then it does');
select is(private.matches_played(pg_temp.id('home')), 1, 'for both');
select pg_temp.time_is(0, '12:00');

-- ---------- when nobody accepts ----------
select pg_temp.act_as(1);
select pg_temp.clear();
select pg_temp.keep('n', pg_temp.book(6));
select is(pg_temp.ask('n', 'away', 't1'), 2, 'two teams for another match');
select pg_temp.act_as(6);
select public.decline_challenge(pg_temp.code('n'), pg_temp.id('away'));
select is(pg_temp.told('match_declined'), '', 'one no');
select pg_temp.act_as(9);
select public.decline_challenge(pg_temp.code('n'), pg_temp.id('t1'));
select is(pg_temp.told('match_declined'), 'Ana/Quintas FC Bruno/Quintas FC', 'and with the last one, whoever asked is told');
select is(pg_temp.payload('match_declined', 'home') -> 'opponent', 'null'::jsonb, 'without a team''s name: it was all of them');
select lives_ok($$ select pg_temp.keep('n1', pg_temp.accept('n', 't1')) $$, 'someone who said no can still change their mind');

-- ---------- a name, a pick, or a search ----------
select pg_temp.act_as(1);
select pg_temp.keep('p', pg_temp.book(9, 'Zeta', opponent_id => pg_temp.id('t6')));
select is(pg_temp.seen('p') ->> 'invited', pg_temp.id('t6')::text, 'a team already played can be picked, as before');
select pg_temp.act_as(14);
select is(pg_temp.preview('p') ->> 'captain', 'Bruno', 'and it sees who the captain is, as before');
select pg_temp.act_as(1);
select is(pg_temp.ask('p', 'away'), 1, 'looking for others at the same time');
select is(pg_temp.asked('p'), 'Os Outros pending, Zeta pending', 'keeps the first one waiting');
select is(pg_temp.seen('p') -> 'opponent', 'null'::jsonb, 'the match is for whoever accepts first');
select is(pg_temp.seen('p') -> 'invited', 'null'::jsonb, 'and not against one of them');
select is(pg_temp.edit('p', 9, '21:00', ''), 'saved', 'saving the form without a name');
select is(pg_temp.asked('p'), 'Os Outros pending, Zeta pending', 'changes nothing');
select is(pg_temp.edit('p', 9, '21:00', 'os outros'), 'saved', 'writing the name of one of them');
select is(pg_temp.asked('p'), 'Os Outros pending, Zeta withdrawn', 'keeps that one and takes back the rest');
select is(pg_temp.edit('p', 9, '21:00', 'Vizinhos'), 'saved', 'and writing any other');
select is(pg_temp.asked('p'), 'Os Outros withdrawn, Zeta withdrawn', 'takes back everything');
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.accept('p', 'away') $$, 'P0001', 'challenge_withdrawn', 'so a match against someone else can''t be accepted by mistake');
select pg_temp.act_as(8);
select pg_temp.keep('fresh', public.create_team('Recém', 'Lisboa'));
select is(pg_temp.preview('p') ->> 'captain', 'Bruno', 'the link still works for whoever gets it');

-- ---------- someone who runs two of the teams ----------
select pg_temp.act_as(10);
select pg_temp.keep('t2b', public.create_team('Beta B', 'Sintra'));
select pg_temp.open_at('t2b', 1);
select pg_temp.act_as(1);
select pg_temp.clear();
select pg_temp.keep('two', pg_temp.book(12));
select is(pg_temp.ask('two', 't2', 't2b'), 2, 'both of someone''s teams');
select is(pg_temp.told('match_challenged'), 'João/Beta João/Beta B', 'one alert for each');
select public.withdraw_challenge(pg_temp.id('two'), pg_temp.id('t2'));
select pg_temp.act_as(10);
select is(jsonb_path_query_array(pg_temp.preview('two') -> 'teams', '$[*].name'), '["Beta B"]'::jsonb, 'taking one back leaves the other');
select lives_ok($$ select pg_temp.accept('two', 't2b') $$, 'which can accept');
select is(pg_temp.told('challenge_taken'), '', 'and nobody is told what they just did');

-- ---------- how many can be waiting for one team ----------
select pg_temp.act_as(1);
select pg_temp.keep('m' || n, pg_temp.book(14 + n)) from generate_series(1, 4) n;
select is(pg_temp.ask('m1', 't1') + pg_temp.ask('m2', 't1') + pg_temp.ask('m3', 't1'), 3, 'three challenges to the same team can wait');
select ok(pg_temp.found('m4') not like '%Alfa%', 'and then it isn''t shown to this one');
select pg_temp.act_as(13);
select public.save_open_team(pg_temp.id('t5'), true, 'medium', 20, '{0,1,2,3,4,5,6}', true);
select pg_temp.keep('e' || n, pg_temp.book(14 + n, team => 't5', clock => '18:00')) from generate_series(1, 3) n;
select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id('e1')), 38.75, -9.15);
select is(pg_temp.ask('e1', 't1') + pg_temp.ask('e2', 't1'), 2, 'someone else can still ask, up to 5 in all');
select ok(pg_temp.found('e3') not like '%Alfa%', 'and then nobody finds it until it answers');

-- ---------- blocking ----------
select pg_temp.act_as(9);
select throws_ok($$ select public.block_team(pg_temp.id('t1'), 'NOTACODE') $$, 'P0001', 'challenge_not_found', 'only a team that challenged this one can be blocked');
select pg_temp.act_as(7);
select throws_ok($$ select public.block_team(pg_temp.id('away'), pg_temp.code('m1')) $$, '42501', 'not_staff', 'and only by its captain or admin');
select pg_temp.clear();
select pg_temp.act_as(9);
select lives_ok($$ select public.block_team(pg_temp.id('t1'), pg_temp.code('m1')) $$, 'blocking a team');
select is(pg_temp.asked('m1') || ', ' || pg_temp.asked('m2') || ', ' || pg_temp.asked('m3'), 'Alfa declined, Alfa declined, Alfa declined', 'refuses everything it had waiting');
select is(pg_temp.asked('e1'), 'Alfa pending', 'and nothing from anyone else');
select is(public.open_team_settings(pg_temp.id('t1')) -> 'blocked' -> 0 ->> 'name', 'Quintas FC', 'it''s on the list');
select is((select count(*)::int from public.notifications), 0, 'whoever blocks isn''t told anything');
select pg_temp.act_as(1);
select is((select string_agg(distinct type, ' ') from public.notifications), 'match_declined', 'the other team only hears a no');
select ok(pg_temp.found('m4') not like '%Alfa%', 'and doesn''t find it any more');
select throws_ok($$ select pg_temp.book(20, 'Alfa', opponent_id => pg_temp.id('t1')) $$, 'P0001', 'bad_opponent', 'or picks it from the ones it played');
select ok(not exists (select 1 from public.past_opponents(pg_temp.id('home')) where name = 'Alfa'), 'where it isn''t either');
select is(public.open_team_settings(pg_temp.id('home')) -> 'blocked', '[]'::jsonb, 'nothing tells them');
select pg_temp.act_as(9);
select pg_temp.keep('b', pg_temp.book(21, team => 't1', venue => 'Campo Alfa'));
select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id('b')), 38.75, -9.15);
select pg_temp.act_as(1);
select public.save_open_area(pg_temp.id('home'), 'Lisboa', 38.75, -9.15), public.save_open_team(pg_temp.id('home'), true, 'casual', 20, '{0,1,2,3,4,5,6}', true);
select pg_temp.act_as(9);
select ok(pg_temp.found('b') not like '%Quintas%', 'the one that blocked doesn''t find them either');
select throws_ok($$ select public.unblock_team(pg_temp.id('home'), pg_temp.id('t1')) $$, '42501', 'not_staff', 'only its own list');
select lives_ok($$ select public.unblock_team(pg_temp.id('t1'), pg_temp.id('home')) $$, 'and it can change its mind');
select ok(pg_temp.found('b') like '%Quintas FC 5%', 'then they find each other again');

-- ---------- phone numbers ----------
select pg_temp.act_as(3);
select throws_ok($$ select public.save_staff_phone(pg_temp.id('home'), '+351912345678') $$, '42501', 'not_staff', 'a plain member shares no number');
select pg_temp.act_as(2);
select throws_ok($$ select public.save_staff_phone(pg_temp.id('home'), '912345678') $$, '23514', null, 'a number needs its country');
select lives_ok($$ select public.save_staff_phone(pg_temp.id('home'), '+351912345678') $$, 'the captain adds theirs');
select is(public.open_team_settings(pg_temp.id('home')) ->> 'phone', '+351912345678', 'and sees it');
select pg_temp.act_as(1);
select is(public.open_team_settings(pg_temp.id('home')) -> 'phone', 'null'::jsonb, 'the admin only sees their own');
select public.save_staff_phone(pg_temp.id('home'), '+351961111111');
select pg_temp.act_as(14);
select results_eq($$ select * from public.match_contacts(pg_temp.id('g6')) $$, $$ values ('Bruno'::text, '+351912345678'::text), ('Ana', '+351961111111') $$, 'the other team''s captain gets both, the captain first');
select is_empty($$ select * from public.match_contacts(pg_temp.id('g')) $$, 'but only from their own side of the match');
select is_empty($$ select phone from public.match_contacts(pg_temp.id('p')) $$, 'and never before a match is accepted');
select pg_temp.act_as(3);
select is_empty($$ select * from public.match_contacts(pg_temp.id('g')) $$, 'plain members don''t');
select pg_temp.act_as(9);
select is_empty($$ select * from public.match_contacts(pg_temp.id('g6')) $$, 'nor does anyone else');
select pg_temp.act_as(14);
select pg_temp.time_is(6, '23:59');
select is((select count(*)::int from public.match_contacts(pg_temp.id('g6'))), 2, 'they last through the day after the match');
select pg_temp.time_is(7, '00:00');
select is_empty($$ select * from public.match_contacts(pg_temp.id('g6')) $$, 'and not a minute longer');
select pg_temp.time_is(0, '12:00');
select ok(not exists (select 1 from public.notifications where payload::text like '%+351%'), 'no alert carries one');
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('home'), pg_temp.uid(3));
select pg_temp.act_as(14);
select results_eq($$ select name from public.match_contacts(pg_temp.id('g6')) $$, $$ values ('Ana'::text) $$, 'someone who stops being captain takes theirs along');
reset role;
select is((select count(*)::int from private.staff_phones where user_id = pg_temp.uid(2)), 0, 'for good');
-- Whoever creates a team is both, and usually makes someone else captain later.
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('home'), pg_temp.uid(1));
select pg_temp.act_as(14);
select results_eq($$ select * from public.match_contacts(pg_temp.id('g6')) $$, $$ values ('Ana'::text, '+351961111111'::text) $$, 'someone who is both admin and captain appears once');
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('home'), pg_temp.uid(3));
select is(public.open_team_settings(pg_temp.id('home')) ->> 'phone', '+351961111111', 'and keeps their number while they''re still one of the two');
select lives_ok($$ select public.save_staff_phone(pg_temp.id('home'), null) $$, 'and anyone can take theirs away');
select pg_temp.act_as(14);
select is_empty($$ select * from public.match_contacts(pg_temp.id('g6')) $$, 'at any time');
select pg_temp.act_as(3);
select public.save_staff_phone(pg_temp.id('home'), '+351933333333');
select public.set_event_cancelled(pg_temp.id('g'), true);
select pg_temp.act_as(14);
select is_empty($$ select * from public.match_contacts(pg_temp.id('g6')) $$, 'a cancelled match shows none');

-- ---------- the sender ----------
select pg_temp.act_as(1);
select pg_temp.keep('s', pg_temp.book(22));
select pg_temp.clear();
select is(pg_temp.ask('s', 'away', 't2', 't4'), 3, 'three teams for the sender to tell');
select public.withdraw_challenge(pg_temp.id('s'), pg_temp.id('t2'));
reset role;
update private.match_invites set status = 'declined' where team_id = pg_temp.id('t4') and status = 'pending';
select is(pg_temp.claimed(), 'match_challenged/Os Outros match_challenged/Os Outros', 'only the ones still waiting for an answer are sent, each with its own team');
select pg_temp.sent();
select pg_temp.act_as(8);
select pg_temp.accept('s', 'fresh');
reset role;
select is(pg_temp.claimed(), 'challenge_taken/Os Outros challenge_taken/Os Outros match_accepted/Quintas FC match_accepted/Quintas FC', 'and then that it''s taken');

-- ---------- when it can't be offered ----------
select pg_temp.act_as(1);
select pg_temp.keep('x', pg_temp.book(23));
select public.set_event_cancelled(pg_temp.id('x'), true);
select throws_ok($$ select pg_temp.found('x') $$, 'P0001', 'game_cancelled', 'not a cancelled match');
select public.set_event_cancelled(pg_temp.id('x'), false);
select pg_temp.time_is(23, '21:00');
select throws_ok($$ select pg_temp.found('x') $$, 'P0001', 'game_started', 'nor one that started');
select pg_temp.time_is(0, '12:00');
select pg_temp.keep('plain', (select public.create_event(pg_temp.id('home'), 'game', pg_temp.day(24), '21:00', 60, 'Campo do Bairro', 'Rua A, Lisboa', 10, 5000, 24, false)));
select throws_ok($$ select pg_temp.found('plain') $$, 'P0001', 'game_not_found', 'nor a game among ourselves');
reset role;
insert into private.team_billing (team_id, testing) values (pg_temp.id('home'), true) on conflict (team_id) do update set testing = true;
update public.teams set trial_ends_at = now() - interval '30 days' where id = pg_temp.id('home');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.found('x') $$, 'P0001', 'team_paused', 'nor by a paused team');
reset role;
update private.team_billing set testing = false where team_id = pg_temp.id('home');

-- ---------- when nobody was ever found ----------
select pg_temp.act_as(1);
select pg_temp.keep('alone', pg_temp.book(25)), pg_temp.keep('named', pg_temp.book(26, 'Vizinhos'));
reset role;
select pg_temp.time_is(25, '22:30');
select set_config('request.jwt.claims', '', true); -- as the timed job runs
select pg_temp.clear();
select is(private.queue_result_reminders(), 0, 'nobody is asked how a match without an opponent went');
select pg_temp.act_as(1);
select ok(not exists (select 1 from jsonb_array_elements(public.team_results(pg_temp.id('home')) -> 'matches') m where m ->> 'event_id' = pg_temp.id('alone')::text), 'and it isn''t among the results');
select lives_ok($$ select public.save_match_result(pg_temp.id('alone'), 4, 2, '[]') $$, 'but if they found someone after all, the score can be written');
select is((select m -> 'us' from jsonb_array_elements(public.team_results(pg_temp.id('home')) -> 'matches') m where m ->> 'event_id' = pg_temp.id('alone')::text), '4'::jsonb, 'and then it''s there');
reset role;
select pg_temp.time_is(26, '22:30');
select set_config('request.jwt.claims', '', true); -- as the timed job runs
select is(private.queue_result_reminders(), 2, 'with a name, the captain and the admin are asked as before');
select pg_temp.time_is(0, '12:00');

-- ---------- teams that leave ----------
select pg_temp.act_as(1);
select is(pg_temp.ask('x', 't4', 't5'), 2, 'two more teams');
select pg_temp.act_as(12);
select lives_ok($$ select public.leave_team(pg_temp.id('t4')) $$, 'one closes');
select pg_temp.act_as(1);
select is(pg_temp.asked('x'), 'Epsilon pending', 'and leaves the list');
select pg_temp.act_as(13);
select pg_temp.accept('x', 't5');
select public.leave_team(pg_temp.id('t5'));
select pg_temp.act_as(1);
select is(pg_temp.seen('x') ->> 'opponent', 'Epsilon', 'one that accepted and closes leaves its name, as before');
select ok(pg_temp.found('x') like '%Os Outros%', 'and the match can be offered again');

reset role;
select * from finish();
rollback;
