-- Results of matches between teams: writing the score, agreeing on it, who scored, and the numbers (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(136);

-- On this computer there may be teams, alerts and a sender already (seed.sql). These tests start without any.
delete from public.teams;
delete from public.notifications;
delete from vault.secrets where name in ('notifications_url', 'vapid_public', 'vapid_private');
update private.billing set launch_at = null;

-- Quintas FC: Ana is admin, Bruno is captain, Carla and Diogo are members. Os Outros: Eva is admin, Fábio is captain, Gil is a member.
-- Hugo is in neither.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'r' || n || '@test.local' from generate_series(1, 8) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo'])[n], 'mid'
  from generate_series(1, 8) n;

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

-- Results go by private.clock(). Here it says whatever the test needs.
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(days int, clock time) returns void language sql as $$ select set_config('test.now', pg_temp.at(days, clock)::text, true) $$;

create function pg_temp.code(event text) returns text language sql security definer as
  $$ select m.code from private.matches m join public.events e on e.match_id = m.id where e.id = pg_temp.id(event) $$;
/* Bruno's team challenges, 21:00 to 22:00. With `other`, Fábio's accepts and gets a game of that name. */
create function pg_temp.play(name text, days int, other text default null) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(2);
  perform pg_temp.keep(name, public.create_match(pg_temp.id('home'), pg_temp.day(days), '21:00', 60, 'Campo do Bairro', 'Rua A', 5, 2500, 24, 'Os Outros'));
  if other is not null then
    perform pg_temp.act_as(6);
    perform pg_temp.keep(other, public.accept_challenge(pg_temp.code(name), pg_temp.id('away'), public.challenge_preview(pg_temp.code(name)) ->> 'terms'));
    perform pg_temp.act_as(2);
  end if;
end $$;
create function pg_temp.res(event text) returns jsonb language sql as $$ select match -> 'result' from public.event_matches(p_event_id => pg_temp.id(event)) $$;
/* What a screen shows of it: "waiting 5-3 mine". */
create function pg_temp.brief(event text) returns text language sql as $$
  select concat_ws(' ', r ->> 'state', (r ->> 'us') || '-' || (r ->> 'them'), case when (r ->> 'mine')::boolean then 'mine' end,
    'they say ' || (r ->> 'their_us') || '-' || (r ->> 'their_them'), case when (r ->> 'closed')::boolean then 'closed' end)
  from pg_temp.res(event) r $$;
/* Saves as someone who sees the match as it is now. Players: 'id:goals id:goals'. */
create function pg_temp.save(event text, us int, them int, players text default '') returns void language sql as $$
  select public.save_match_result(pg_temp.id(event), us, them,
    (select coalesce(jsonb_agg(jsonb_build_object('id', split_part(x, ':', 1), 'goals', split_part(x, ':', 2)::int)), '[]') from regexp_split_to_table(nullif(players, ''), ' ') x),
    pg_temp.res(event) ->> 'version') $$;
create function pg_temp.agree(event text, us int, them int) returns void language sql as $$ select public.confirm_match_result(pg_temp.id(event), us, them) $$;
create function pg_temp.who(people jsonb) returns text language sql as $$ select string_agg((x ->> 'name') || ' ' || (x ->> 'goals'), ', ') from jsonb_array_elements(people) x $$;
create function pg_temp.players(n int, goals int) returns text language sql as $$ select pg_temp.uid(n) || ':' || goals $$;
create function pg_temp.told(event text, kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  where n.event_id = pg_temp.id(event) and n.type = kind $$;
create function pg_temp.payload(event text, kind text) returns text language sql security definer as $$
  select concat_ws(' ', (payload ->> 'team') || ' ' || (payload ->> 'us') || '-' || (payload ->> 'them') || ' ' || (payload ->> 'opponent'), 'was ' || (payload ->> 'was_us') || '-' || (payload ->> 'was_them'))
  from public.notifications where event_id = pg_temp.id(event) and type = kind limit 1 $$;
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.sent() returns void language sql security definer as $$ update private.notification_queue set done_at = private.clock(), outcome = 'push' $$;
create function pg_temp.remind() returns int language sql security definer as $$ select private.queue_result_reminders() $$;
create function pg_temp.claimed() returns text language plpgsql security definer as $$
begin
  perform private.claim_notifications(private.secret('notifications_key'));
  return (select coalesce(string_agg(distinct n.type, ' ' order by n.type), '') from public.notifications n join private.notification_queue q on q.notification_id = n.id
    where q.done_at is not null or q.leased_until is not null);
end $$;
/* "Carla 2/3" is two matches and three goals. */
create function pg_temp.numbers(team text) returns text language sql as $$
  select string_agg((x ->> 'name') || ' ' || (x ->> 'matches') || '/' || (x ->> 'goals'), ', ') from jsonb_array_elements(public.team_results(pg_temp.id(team)) -> 'players') x $$;
create function pg_temp.record(team text) returns text language sql as $$
  select concat_ws(' ', r ->> 'won', r ->> 'drawn', r ->> 'lost', (r ->> 'scored') || '-' || (r ->> 'conceded')) from (select public.team_results(pg_temp.id(team)) -> 'record' as r) x $$;
create function pg_temp.guest(event text) returns text language sql security definer as $$ select id::text from public.event_guests where event_id = pg_temp.id(event) limit 1 $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('home', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(2, 4) n;
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('home'), pg_temp.uid(2));
select pg_temp.act_as(5);
select pg_temp.keep('away', public.create_team('Os Outros', 'Porto'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(6, 7) n;
select pg_temp.act_as(5);
select public.set_captain(pg_temp.id('away'), pg_temp.uid(6));

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('private', t, r, array[]::text[], t || ' is closed to ' || r)
  from unnest(array['match_scores', 'match_players']) t, unnest(array['anon', 'authenticated', 'service_role']) r;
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

-- ---------- when, and who ----------
select pg_temp.play('m1', 3, 'a1');
select pg_temp.act_as(2);
select public.set_rsvp(pg_temp.id('m1'), 'going', 0);
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('m1'), 'going', 0);
select public.add_guest(pg_temp.id('m1'), 'Zeca');
select pg_temp.act_as(4);
select public.set_rsvp(pg_temp.id('m1'), 'not_going', 0);
select pg_temp.act_as(7);
select public.set_rsvp(pg_temp.id('a1'), 'going', 0);
select pg_temp.act_as(2);
select is(pg_temp.res('m1'), null, 'a match nobody has written about has no result');
select pg_temp.time_is(3, '20:59');
select throws_ok($$ select pg_temp.save('m1', 5, 3) $$, 'P0001', 'game_not_started', 'there''s no score before it starts');
select throws_ok($$ select pg_temp.agree('m1', 5, 3) $$, 'P0001', 'game_not_started', 'and nothing to confirm');
select is(public.team_results(pg_temp.id('home')) -> 'matches', '[]'::jsonb, 'a match to come isn''t in the results');
select pg_temp.time_is(3, '21:50');
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.save('m1', 5, 3) $$, '42501', 'not_staff', 'a plain member can''t write it');
select throws_ok($$ select pg_temp.agree('m1', 5, 3) $$, '42501', 'not_staff', 'nor confirm it');
select pg_temp.act_as(6);
select throws_ok($$ select public.save_match_result(pg_temp.id('m1'), 5, 3, '[]') $$, '42501', 'not_staff', 'and the other captain can''t write it in our game');
select pg_temp.act_as(8);
select throws_ok($$ select public.save_match_result(pg_temp.id('m1'), 5, 3, '[]') $$, '42501', 'not_staff', 'nor can anyone from outside');
select throws_ok($$ select public.save_match_result(gen_random_uuid(), 5, 3, '[]') $$, 'P0001', 'game_not_found', 'a game that doesn''t exist has no result');
select throws_ok($$ select public.team_results(pg_temp.id('home')) $$, 'P0001', 'not_member', 'someone from outside can''t see a team''s results');
select is((select count(*)::int from public.event_matches(p_event_id => pg_temp.id('m1'))), 0, 'nor one match');
select pg_temp.act_as(2);
select pg_temp.keep('plain', public.create_event(pg_temp.id('home'), 'game', pg_temp.day(1), '20:00', 60, 'Pista', '', 10, 0, 24, false));
select throws_ok($$ select public.save_match_result(pg_temp.id('plain'), 5, 3, '[]') $$, 'P0001', 'game_not_found', 'and an ordinary game isn''t a match');

-- ---------- what can be written ----------
select throws_ok($$ select pg_temp.save('m1', -1, 3) $$, '23514', 'bad_result', 'no negative scores');
select throws_ok($$ select pg_temp.save('m1', 5, 100) $$, '23514', 'bad_result', 'nor absurd ones');
select throws_ok($$ select pg_temp.save('m1', null, 3) $$, '23514', 'bad_result', 'both teams need one');
select throws_ok($$ select public.save_match_result(pg_temp.id('m1'), 5, 3, '{}') $$, '23514', 'bad_result', 'the players are a list');
select throws_ok($$ select pg_temp.save('m1', 5, 3, pg_temp.players(2, 1) || ' ' || pg_temp.players(2, 1)) $$, '23514', 'bad_result', 'nobody is in it twice');
select throws_ok($$ select pg_temp.save('m1', 5, 3, pg_temp.players(2, -1)) $$, '23514', 'bad_result', 'nobody scores less than zero');
select throws_ok($$ select pg_temp.save('m1', 5, 3, pg_temp.players(2, 3) || ' ' || pg_temp.players(3, 3)) $$, 'P0001', 'too_many_scorers', 'the scorers can''t have more goals than the team');
select throws_ok($$ select pg_temp.save('m1', 5, 3, pg_temp.players(7, 1)) $$, 'P0001', 'not_member', 'someone from the other team didn''t play for us');
select throws_ok($$ select pg_temp.save('m1', 5, 3, gen_random_uuid() || ':1') $$, 'P0001', 'not_member', 'nor a guest who isn''t there');
select is(pg_temp.res('m1'), null, 'and none of that left anything behind');

-- ---------- one team writes, the other confirms ----------
select pg_temp.clear();
select lives_ok($$ select pg_temp.save('m1', 5, 3, pg_temp.players(2, 1) || ' ' || pg_temp.players(3, 2) || ' ' || pg_temp.players(4, 0) || ' ' || pg_temp.guest('m1') || ':1') $$,
  'the captain writes it during the match, with someone who had said no and a guest');
select is(pg_temp.brief('m1'), 'waiting 5-3 mine', 'it waits for the other team');
select is(pg_temp.who(pg_temp.res('m1') -> 'lineup'), 'Carla 2, Bruno 1, Zeca 1, Diogo 0', 'with who played and scored');
select is((pg_temp.res('m1') ->> 'counts_at')::timestamptz, pg_temp.at(5, '21:50'), 'and 48 hours to answer');
select is(pg_temp.told('a1', 'result_written'), 'Eva Fábio', 'the other captain and admin are told');
select is(pg_temp.payload('a1', 'result_written'), 'Os Outros 3-5 Quintas FC', 'with their own team first');
select is(pg_temp.told('m1', 'result_written'), '', 'and nobody in our team');
select is(pg_temp.record('home'), '0 0 0 0-0', 'it isn''t in the record yet');
select is(pg_temp.numbers('home'), 'Carla 1/2, Bruno 1/1, Diogo 1/0', 'but our players already have theirs. A guest isn''t in the team');
select pg_temp.act_as(3);
select is(pg_temp.brief('m1'), 'waiting 5-3 mine', 'every member sees it');
select pg_temp.act_as(7);
select is(pg_temp.brief('a1'), 'waiting 3-5', 'the other team sees it the other way round');
select is(pg_temp.who(pg_temp.res('a1') -> 'their_scorers'), 'Carla 2, Bruno 1, Zeca 1', 'with who scored, but not who else played');
select is(pg_temp.res('a1') -> 'lineup', null, 'and that they haven''t written who played');
select is(pg_temp.numbers('away'), null, 'their numbers wait for their captain, or for the score to count');
select pg_temp.act_as(6);
select throws_ok($$ select pg_temp.agree('a1', 5, 3) $$, 'P0001', 'match_changed', 'a yes is about the score on the screen');
select pg_temp.clear();
select lives_ok($$ select pg_temp.agree('a1', 3, 5) $$, 'their captain confirms it');
select is(pg_temp.brief('a1'), 'final 3-5 mine closed', 'and it counts');
select is(pg_temp.told('m1', 'result_confirmed'), 'Ana Bruno', 'our captain and admin are told');
select is(pg_temp.payload('m1', 'result_confirmed'), 'Quintas FC 5-3 Os Outros', 'with our team first');
select is(pg_temp.told('a1', 'result_confirmed'), '', 'and only them');
select is(pg_temp.record('away'), '0 0 1 3-5', 'it''s a defeat for them');
select is(pg_temp.numbers('away'), 'Gil 1/0', 'whoever said "Vou" has the match, because nobody wrote who played');
select lives_ok($$ select pg_temp.agree('a1', 3, 5) $$, 'a second tap changes nothing');
select is(pg_temp.told('m1', 'result_confirmed'), 'Ana Bruno', 'and tells nobody twice');
select throws_ok($$ select pg_temp.agree('a1', 4, 5) $$, 'P0001', 'match_changed', 'another score can''t be confirmed now');
select throws_ok($$ select pg_temp.save('a1', 4, 5) $$, 'P0001', 'result_closed', 'nor written');
select lives_ok($$ select pg_temp.save('a1', 3, 5, pg_temp.players(6, 2) || ' ' || pg_temp.players(5, 0)) $$, 'but who played still can');
select is(pg_temp.numbers('away'), 'Fábio 1/2, Eva 1/0', 'and takes the place of the answers');
select is(pg_temp.told('m1', 'result_confirmed'), 'Ana Bruno', 'which is news to nobody');
select pg_temp.act_as(2);
select is(pg_temp.record('home'), '1 0 0 5-3', 'and a win for us');
select is(pg_temp.who(pg_temp.res('m1') -> 'their_scorers'), 'Fábio 2', 'we see who scored for them');
select throws_ok($$ select pg_temp.save('m1', 6, 3) $$, 'P0001', 'result_closed', 'we can''t change a score that counts either');
select throws_ok($$ select pg_temp.save('m1', 5, 3, pg_temp.players(3, 6)) $$, 'P0001', 'too_many_scorers', 'and the scorers still have to fit in it');

-- ---------- without an answer in 48 hours ----------
select pg_temp.play('m2', 10, 'a2');
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('m2'), 'going', 0);
select pg_temp.act_as(6);
select pg_temp.time_is(10, '22:00');
select pg_temp.save('a2', 4, 4, pg_temp.players(6, 1));
select pg_temp.time_is(11, '22:00');
select pg_temp.clear();
select pg_temp.save('a2', 4, 4, pg_temp.players(6, 2));
select is((pg_temp.res('a2') ->> 'counts_at')::timestamptz, pg_temp.at(12, '22:00'), 'changing only the scorers doesn''t start the 48 hours again');
select is(pg_temp.told('m2', 'result_written'), '', 'nor tell the other team');
select pg_temp.save('a2', 4, 5, pg_temp.players(6, 2));
select is((pg_temp.res('a2') ->> 'counts_at')::timestamptz, pg_temp.at(13, '22:00'), 'another score does');
select is(pg_temp.payload('m2', 'result_written'), 'Quintas FC 5-4 Os Outros', 'and tells them');
select pg_temp.time_is(13, '21:59');
select is(pg_temp.brief('a2'), 'waiting 4-5 mine', 'a minute before, it still waits');
select pg_temp.time_is(13, '22:00');
select is(pg_temp.brief('a2'), 'final 4-5 mine closed', 'after 48 hours without an answer, it counts');
select pg_temp.act_as(2);
select is(pg_temp.brief('m2'), 'final 5-4 closed', 'for the team that never answered too');
select is(pg_temp.record('home'), '2 0 0 10-7', 'and goes into its record');
select is(pg_temp.numbers('home'), 'Carla 2/2, Bruno 1/1, Diogo 1/0', 'where whoever said "Vou" gets the match');
select throws_ok($$ select pg_temp.save('m2', 6, 4) $$, 'P0001', 'result_closed', 'by then it''s too late to disagree');
select lives_ok($$ select pg_temp.save('m2', 5, 4, pg_temp.players(2, 5)) $$, 'but not to write who played');
select is(pg_temp.brief('m2'), 'final 5-4 mine closed', 'which agrees with the score');
select is(pg_temp.numbers('home'), 'Bruno 2/6, Carla 1/2, Diogo 1/0', 'and corrects the numbers');

-- ---------- the two teams disagree ----------
select pg_temp.play('m3', 20, 'a3');
select pg_temp.time_is(20, '22:00');
select pg_temp.save('m3', 4, 2, pg_temp.players(2, 1) || ' ' || pg_temp.players(3, 3));
select pg_temp.act_as(6);
select pg_temp.clear();
select pg_temp.save('a3', 2, 3, pg_temp.players(7, 1));
select is(pg_temp.brief('a3'), 'disputed 2-3 mine they say 2-4', 'the other team says something else');
select is(pg_temp.told('m3', 'result_disputed'), 'Ana Bruno', 'and we''re told');
select is(pg_temp.payload('m3', 'result_disputed'), 'Quintas FC 3-2 Os Outros was 4-2', 'with both scores');
select pg_temp.time_is(25, '12:00');
select pg_temp.act_as(2);
select is(pg_temp.brief('m3'), 'disputed 4-2 mine they say 3-2', 'no time settles it');
select is(pg_temp.record('home'), '2 0 0 10-7', 'and it stays out of the record');
select is(pg_temp.numbers('home'), 'Bruno 3/7, Carla 2/5, Diogo 1/0', 'but not out of our own players'' numbers');
select throws_ok($$ select pg_temp.agree('m3', 3, 2) $$, 'P0001', 'too_many_scorers', 'accepting fewer goals than our scorers have needs the scorers right first');
select throws_ok($$ select pg_temp.save('m3', 3, 2, pg_temp.players(2, 1) || ' ' || pg_temp.players(3, 3)) $$, 'P0001', 'too_many_scorers', 'however it''s done');
select pg_temp.clear();
select pg_temp.save('m3', 5, 2, pg_temp.players(3, 3));
select is(pg_temp.told('a3', 'result_disputed'), 'Eva Fábio', 'saying a third thing tells the other team again');
select lives_ok($$ select pg_temp.save('m3', 3, 2, pg_temp.players(2, 1) || ' ' || pg_temp.players(3, 2)) $$, 'saying the same as they do settles it');
select is(pg_temp.brief('m3'), 'final 3-2 mine closed', 'and then it counts');
select is(pg_temp.told('a3', 'result_confirmed'), 'Eva Fábio', 'which they hear about');
select is(pg_temp.told('a3', 'result_disputed'), '', 'instead of a disagreement that''s over');
select pg_temp.play('m4', 26, 'a4');
select pg_temp.time_is(26, '22:00');
select pg_temp.save('m4', 1, 1);
select is(pg_temp.res('m4') -> 'lineup', '[]'::jsonb, 'a score can go without players');
select pg_temp.act_as(6);
select pg_temp.save('a4', 1, 2);
select pg_temp.agree('a4', 1, 1);
select is(pg_temp.brief('a4'), 'final 1-1 mine closed', 'whoever disagreed can also accept the first score, in one tap');

-- ---------- two people at once ----------
select pg_temp.play('m5', 30, 'a5');
select pg_temp.time_is(30, '22:00');
select pg_temp.save('m5', 2, 0, pg_temp.players(3, 2));
select pg_temp.act_as(1);
select throws_ok($$ select public.save_match_result(pg_temp.id('m5'), 2, 0, '[]') $$, 'P0001', 'match_changed', 'the admin can''t wipe out what the captain has just written without seeing it');
select is(pg_temp.who(pg_temp.res('m5') -> 'lineup'), 'Carla 2', 'so the scorers are still there');
select pg_temp.act_as(6);
select throws_ok($$ select public.save_match_result(pg_temp.id('a5'), 0, 2, '[]') $$, 'P0001', 'match_changed', 'and the other captain has to see our score before writing theirs');

-- ---------- a team that isn't here ----------
select pg_temp.play('m6', 35);
select pg_temp.time_is(35, '22:00');
select pg_temp.clear();
select pg_temp.save('m6', 2, 6, pg_temp.players(4, 2));
select is(pg_temp.brief('m6'), 'final 2-6 mine', 'against a team without the app it counts at once, and stays open to correct');
select pg_temp.save('m6', 3, 6, pg_temp.players(4, 3));
select is(pg_temp.brief('m6'), 'final 3-6 mine', 'as often as needed');
select is((select count(*)::int from public.notifications where type like 'result_%'), 0, 'with nobody to tell');

-- ---------- someone leaves, or deletes their account ----------
select pg_temp.act_as(1);
select public.remove_member(pg_temp.id('home'), pg_temp.uid(4));
select is(pg_temp.numbers('home'), 'Bruno 3/7, Carla 3/6', 'someone who left isn''t in the numbers');
select is(pg_temp.who(pg_temp.res('m6') -> 'lineup'), 'Diogo 3', 'but the match still says who scored');
select lives_ok($$ select pg_temp.save('m6', 4, 6, pg_temp.players(4, 3) || ' ' || pg_temp.players(3, 1)) $$, 'and can still be corrected with them in it');
-- The form ticks whoever said "Vou", even if they left the team since, and players found nearby. Neither is a member.
reset role;
delete from private.match_players where event_id = pg_temp.id('m6');
insert into public.rsvps (event_id, team_id, user_id, status, answered_at) values (pg_temp.id('m6'), pg_temp.id('home'), pg_temp.uid(4), 'going', now()) on conflict do nothing;
insert into public.event_guests (event_id, team_id, name, user_id) values (pg_temp.id('m6'), pg_temp.id('home'), 'Gil', pg_temp.uid(7));
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.save('m6', 4, 6, pg_temp.players(4, 2) || ' ' || pg_temp.players(7, 1) || ' ' || pg_temp.players(3, 1)) $$, 'who said yes and then left, and who was found nearby, can be in it from the start');
select is(jsonb_array_length(pg_temp.res('m6') -> 'lineup'), 3, 'and all three are');
reset role;
delete from public.event_guests where event_id = pg_temp.id('m6');
delete from private.match_players where event_id = pg_temp.id('m6') and user_id = pg_temp.uid(7);
delete from auth.users where id = pg_temp.uid(4);
select pg_temp.act_as(1);
select is(pg_temp.who(pg_temp.res('m6') -> 'lineup'), 'Carla 1', 'a deleted account takes its name with it');
select is(pg_temp.brief('m6'), 'final 4-6 mine', 'and leaves the score');

-- ---------- "Como ficou?" ----------
select pg_temp.play('m7', 40, 'a7');
select pg_temp.play('m8', 40);
select pg_temp.time_is(40, '21:59');
select pg_temp.clear();
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.remind(), 0, 'nobody is asked before the match ends');
select pg_temp.time_is(40, '22:00');
select is(pg_temp.remind(), 6, 'then the captain and the admin of each team are');
select is(pg_temp.told('a7', 'result_missing'), 'Eva Fábio', 'both teams');
select is(pg_temp.told('m8', 'result_missing'), 'Ana Bruno', 'and against a team that isn''t here');
select pg_temp.time_is(40, '22:05');
select is(pg_temp.remind(), 0, 'once, however often the job runs');
select is(pg_temp.claimed(), 'result_missing', 'and it goes out');
select pg_temp.clear();
select pg_temp.time_is(40, '23:30');
select is(pg_temp.remind(), 0, 'never at night');
select pg_temp.time_is(41, '09:00');
select is(pg_temp.remind(), 6, 'a late match waits for the morning');
select pg_temp.act_as(2);
select pg_temp.save('m7', 3, 3);
select pg_temp.save('m8', 3, 3);
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.claimed(), 'result_written', 'whoever wrote it meanwhile isn''t asked, and the other team only gets the score');
select pg_temp.clear();
select is(pg_temp.remind(), 0, 'nobody is asked about a match with a score');
select pg_temp.play('m9', 45, 'a9');
select public.set_event_cancelled(pg_temp.id('m9'), true);
select pg_temp.time_is(45, '22:00');
select throws_ok($$ select pg_temp.save('m9', 1, 0) $$, 'P0001', 'game_cancelled', 'a cancelled match has no score');
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.remind(), 0, 'and nobody is asked about it');
select pg_temp.play('m10', 47, 'a10');
select pg_temp.time_is(49, '12:00');
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.remind(), 0, 'nor about one from days ago');

-- ---------- alerts that are no longer true ----------
select pg_temp.clear();
select pg_temp.act_as(2);
select pg_temp.save('m10', 3, 1);
select pg_temp.act_as(6);
select pg_temp.agree('a10', 1, 3);
reset role;
select is(pg_temp.claimed(), 'result_confirmed', 'a score that was answered isn''t announced as waiting');
select pg_temp.play('m11', 52, 'a11');
select pg_temp.time_is(52, '23:30');
select pg_temp.clear();
select pg_temp.save('m11', 3, 1);
select pg_temp.save('m11', 3, 2);
select is(pg_temp.payload('a11', 'result_written'), 'Os Outros 2-3 Quintas FC', 'written twice at night, only the last one is kept');
select is(pg_temp.told('a11', 'result_written'), 'Eva Fábio', 'one alert each');
select is(pg_temp.claimed(), '', 'and it waits for the morning');
select pg_temp.time_is(53, '09:00');
select is(pg_temp.claimed(), 'result_written', 'when it goes out');

-- ---------- what the lists show ----------
select pg_temp.act_as(2);
select is((select string_agg((x ->> 'opponent') || coalesce(' ' || (x ->> 'state'), ''), ', ') from (select jsonb_array_elements(public.team_results(pg_temp.id('home')) -> 'matches') x limit 3) l),
  'Os Outros waiting, Os Outros final, Os Outros final', 'the latest matches come first');
select pg_temp.play('m12', 55, 'a12');
select pg_temp.time_is(55, '21:30');
select is((public.team_results(pg_temp.id('home')) -> 'matches' -> 0 ->> 'event_id')::uuid, pg_temp.id('m11'), 'one being played isn''t there yet');
select pg_temp.time_is(55, '22:00');
select is(public.team_results(pg_temp.id('home')) -> 'matches' -> 0 ->> 'event_id', pg_temp.id('m12')::text, 'once it ends it is, even without a score');
select is(public.team_results(pg_temp.id('home')) -> 'matches' -> 0 -> 'state', 'null'::jsonb, 'so there''s always a way to write it');

-- ---------- a team in pause ----------
reset role;
update private.billing set launch_at = pg_temp.at(-100, '12:00');
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.save('m12', 1, 0) $$, 'P0001', 'team_paused', 'a match from a day the team doesn''t have waits for the plan');
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.remind(), 0, 'and nobody is asked about it');
update private.billing set launch_at = null;

-- ---------- a team is deleted ----------
select pg_temp.act_as(2);
select pg_temp.save('m12', 2, 1);
select pg_temp.act_as(6);
select pg_temp.save('a12', 2, 2);
select pg_temp.play('m13', 60, 'a13');
select pg_temp.time_is(60, '22:00');
select pg_temp.act_as(6);
select pg_temp.save('a13', 0, 7, '');
reset role;
delete from public.teams where id = pg_temp.id('away');
select pg_temp.act_as(2);
select is(pg_temp.brief('m1'), 'final 5-3 mine', 'when the other team is deleted, a score that counted still does');
select is(pg_temp.res('m1') -> 'their_scorers', null, 'without the names of its players');
select is(pg_temp.brief('m12'), 'final 2-1 mine', 'one they disagreed about is what we say');
select is(pg_temp.brief('m13'), 'final 7-0', 'and one only they had written stays as they left it');
select lives_ok($$ select pg_temp.save('m13', 6, 0) $$, 'though now it''s ours to correct');
select is(pg_temp.brief('m13'), 'final 6-0 mine', 'and it counts');
reset role;
delete from public.teams where id = pg_temp.id('home');
select is((select count(*)::int from private.match_scores), 0, 'with both teams gone, nothing is left');
select is((select count(*)::int from private.match_players), 0, 'not even who played');

select * from finish();
rollback;
