-- Games: who can create, answer and bring guests, and the weekly job (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(97);

-- On this computer there may be teams with weekly games already, and the nightly job would count them too.
delete from public.teams;

-- Ana is admin, Bruno is captain, Carla and Diogo are members. Eva and Fábio are in another team.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'g' || n || '@test.local' from generate_series(1, 6) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio'])[n], 'mid'
  from generate_series(1, 6) n;

create function pg_temp.uid(n int) returns uuid language sql as
  $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'Europe/Lisbon')::date $$;
create function pg_temp.at(day date, clock time) returns timestamptz language sql stable as $$ select (day + clock) at time zone 'Europe/Lisbon' $$;
/* A game at the usual pitch, `days` from today at 21:00. */
create function pg_temp.new_game(days int, weekly boolean default false, team text default 'team', hours int default 24) returns uuid language sql as
  $$ select public.create_event(pg_temp.id(team), 'game', pg_temp.today() + days, '21:00', 60, 'Campo do Bairro', 'Rua A, Lisboa', 10, 5000, hours, weekly) $$;
create function pg_temp.edit(event text, day date, clock time, scope text, hours int default 24) returns void language sql as
  $$ select public.update_event(pg_temp.id(event), day, clock, 90, 'Campo Novo', '', 12, 6000, hours, scope) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.act_as(1);
select pg_temp.keep('team', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n) , public.join_team(current_setting('test.code')) from generate_series(2, 4) n;
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('team'), pg_temp.uid(2));
select pg_temp.act_as(5);
select pg_temp.keep('other', public.create_team('Os Outros', 'Porto'));

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('public', t, 'authenticated', array['SELECT'], t || ' is read-only for the app')
  from unnest(array['venues', 'event_series', 'events', 'rsvps', 'event_guests']) t;
select table_privs_are('public', t, 'anon', array[]::text[], t || ' is closed to logged-out visitors')
  from unnest(array['venues', 'event_series', 'events', 'rsvps', 'event_guests']) t;
select is_empty(
  $$ select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')
       and p.proname not in ('my_team_ids', 'my_staff_team_ids', 'my_teammate_ids')
       and not exists (select 1 from pg_proc w join pg_namespace wn on wn.oid = w.pronamespace where wn.nspname = 'public' and w.proname = p.proname) $$,
  'the app can only call the functions meant for it, not the helpers behind them');
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
       and p.proname <> all (array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) $$,
  'logged-out visitors can''t call any of our functions, besides the tournaments'' public ones');

-- ---------- who creates games ----------
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.new_game(5) $$, '42501', 'not_staff', 'a plain member can''t create a game');
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.new_game(5) $$, '42501', 'not_staff', 'neither can an admin of another team');
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.keep('admins', pg_temp.new_game(5)) $$, 'the admin creates a game');
select pg_temp.act_as(2);
select lives_ok($$ select pg_temp.keep('game', pg_temp.new_game(6)) $$, 'and so does the captain');
select results_eq(
  $$ select starts_at, ends_at - starts_at, starts_at - rsvp_deadline, min_players::int, cost_cents, status from public.events where id = pg_temp.id('game') $$,
  $$ values (pg_temp.at(pg_temp.today() + 6, '21:00'), interval '1 hour', interval '24 hours', 10, 5000, 'scheduled'::text) $$,
  'at 21:00 in Portugal, with answers closing 24 hours before');
select is((select count(*)::int from public.venues), 1, 'both games use the same saved pitch');
select throws_ok($$ select pg_temp.new_game(-1) $$, 'P0001', 'bad_date', 'a game can''t be in the past');
select throws_ok($$ select pg_temp.new_game(400) $$, 'P0001', 'bad_date', 'or more than a year away');
select throws_ok(
  $$ select public.create_event(pg_temp.id('team'), 'game', pg_temp.today() + 3, '21:00', 60, 'Campo', '', 10, -1, 24, false) $$,
  '23514', null, 'or have a negative price');
select throws_ok($$ insert into public.events (team_id) values (pg_temp.id('team')) $$, '42501', null, 'nobody writes to the table directly');
select lives_ok($$ select pg_temp.keep('soon', pg_temp.new_game(1, hours => 100)) $$, 'a game can be booked after its deadline would have passed');
select is((select rsvp_deadline from public.events where id = pg_temp.id('soon')), (select starts_at from public.events where id = pg_temp.id('soon')),
  'then people can answer until it starts');

-- ---------- who sees them ----------
select pg_temp.act_as(4);
select is((select count(*)::int from public.events), 3, 'a member sees the team''s games');
select is((select address from public.venues), 'Rua A, Lisboa', 'and where the pitch is');
select pg_temp.act_as(5);
select is_empty($$ select 1 from public.events union all select 1 from public.venues union all select 1 from public.event_series $$, 'someone from another team sees nothing');

-- ---------- a pitch from another team ----------
select lives_ok($$ select pg_temp.keep('others', pg_temp.new_game(5, team => 'other')) $$, 'the other team has its own game and pitch');
reset role;
select throws_ok(
  $$ update public.events set venue_id = (select id from public.venues where team_id = pg_temp.id('other')) where id = pg_temp.id('game') $$,
  '23503', null, 'a game can''t use another team''s pitch');
select throws_ok(
  $$ insert into public.rsvps (event_id, user_id, team_id, answered_at) values (pg_temp.id('game'), pg_temp.uid(5), pg_temp.id('other'), now()) $$,
  '23503', null, 'or carry an answer from another team');

-- ---------- answering ----------
select pg_temp.act_as(3);
select results_eq(
  $$ select status, answered_at, late from public.set_rsvp(pg_temp.id('game'), 'going') $$,
  $$ values ('going'::text, now(), false) $$, 'a member says they''re going');
select results_eq(
  $$ select status from public.set_rsvp(pg_temp.id('game'), 'not_going', 0) $$,
  $$ values ('not_going'::text) $$, 'and changes their mind');
reset role;
update public.events set created_at = now() - interval '3 days' where id = pg_temp.id('game');
select pg_temp.act_as(3);
select results_eq(
  $$ select status from public.set_rsvp(pg_temp.id('game'), 'maybe', 3600) $$,
  $$ values ('not_going'::text) $$, 'an answer tapped an hour ago doesn''t replace the newer one');
select pg_temp.act_as(4);
select results_eq(
  $$ select status, answered_at from public.set_rsvp(pg_temp.id('game'), 'going', 7200) $$,
  $$ values ('going'::text, now() - interval '2 hours') $$, 'an answer given without signal keeps the time it was tapped');
select results_eq(
  $$ select status from public.set_rsvp(pg_temp.id('game'), null, 60) $$,
  $$ values (null::text) $$, 'an answer can be taken back');
select results_eq(
  $$ select status from public.set_rsvp(pg_temp.id('game'), 'going', 3600) $$,
  $$ values (null::text) $$, 'and an older one doesn''t bring it back');
select results_eq(
  $$ select answered_at from public.set_rsvp(pg_temp.id('game'), 'going', -99999) $$,
  $$ values (now()) $$, 'nobody can answer from the future');
select throws_ok($$ select public.set_rsvp(pg_temp.id('game'), 'claro') $$, '23514', null, 'only the three answers exist');
select results_eq(
  $$ select user_id, status from public.rsvps order by user_id $$,
  $$ values (pg_temp.uid(3), 'not_going'::text), (pg_temp.uid(4), 'going') $$, 'everyone in the team sees the answers');
select pg_temp.act_as(5);
select throws_ok($$ select public.set_rsvp(pg_temp.id('game'), 'going') $$, 'P0001', 'game_not_found', 'someone from another team can''t answer');
select is_empty($$ select 1 from public.rsvps $$, 'or see the answers');
select throws_ok($$ select public.set_rsvp(gen_random_uuid(), 'going') $$, 'P0001', 'game_not_found', 'a game that doesn''t exist gets the same reply');

-- ---------- late answers ----------
reset role;
update public.events set rsvp_deadline = now() - interval '1 hour' where id = pg_temp.id('game');
select pg_temp.act_as(3);
select results_eq($$ select status, late from public.set_rsvp(pg_temp.id('game'), 'going') $$, $$ values ('going'::text, true) $$, 'after the deadline an answer still counts, marked as late');
select pg_temp.act_as(1);
select results_eq($$ select late from public.set_rsvp(pg_temp.id('game'), 'going', 7200) $$, $$ values (false) $$, 'tapped before the deadline and sent after it isn''t late');
select pg_temp.act_as(2);
select lives_ok($$ select pg_temp.edit('game', pg_temp.today() + 6, '20:00', 'one', 168) $$, 'the captain changes the game after the deadline');
select results_eq(
  $$ select e.rsvp_deadline, r.late from public.events e join public.rsvps r on r.event_id = e.id where e.id = pg_temp.id('game') and r.user_id = pg_temp.uid(3) $$,
  $$ values (now() - interval '1 hour', true) $$, 'a deadline that has passed doesn''t open again on its own');
select lives_ok($$ select pg_temp.edit('game', pg_temp.today() + 6, '20:00', 'one', 2) $$, 'but the captain can give more time');
select results_eq(
  $$ select starts_at, starts_at - rsvp_deadline, ends_at - starts_at, min_players::int, cost_cents from public.events where id = pg_temp.id('game') $$,
  $$ values (pg_temp.at(pg_temp.today() + 6, '20:00'), interval '2 hours', interval '90 minutes', 12, 6000) $$, 'every change is saved');
select is((select bool_or(late) from public.rsvps where event_id = pg_temp.id('game')), false, 'and answers that are now on time stop being late');
select is((select count(*)::int from public.rsvps where event_id = pg_temp.id('game') and status is not null), 3, 'answers survive a change');
select lives_ok($$ select pg_temp.edit('soon', pg_temp.today() + 2, '09:00', 'one', 168) $$, 'a game with everyone still on time is changed');
select is((select rsvp_deadline >= now() from public.events where id = pg_temp.id('soon')), true, 'and nobody loses the time they had to answer');

-- ---------- once it starts ----------
reset role;
update public.events set starts_at = now() - interval '10 minutes', ends_at = now() + interval '50 minutes', rsvp_deadline = now() - interval '1 day',
  created_at = now() - interval '9 days' where id = pg_temp.id('soon');
select pg_temp.act_as(3);
select throws_ok($$ select public.set_rsvp(pg_temp.id('soon'), 'going') $$, 'P0001', 'game_started', 'nobody answers after the start');
select lives_ok($$ select public.set_rsvp(pg_temp.id('soon'), 'going', 1200) $$, 'unless they tapped before it and had no signal');
select throws_ok($$ select public.add_guest(pg_temp.id('soon'), 'Zé') $$, 'P0001', 'game_started', 'or brings a guest');
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.edit('soon', pg_temp.today() + 6, '20:00', 'one') $$, 'P0001', 'game_started', 'the captain can''t change a game that has started');
select throws_ok($$ select public.set_event_cancelled(pg_temp.id('soon'), true) $$, 'P0001', 'game_started', 'or cancel it');

-- ---------- what a plain member can't do ----------
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.edit('game', pg_temp.today() + 6, '20:00', 'one') $$, '42501', 'not_staff', 'a member can''t change a game');
select throws_ok($$ select public.set_event_cancelled(pg_temp.id('game'), true) $$, '42501', 'not_staff', 'or cancel one');
select throws_ok($$ select public.stop_series(pg_temp.id('game')) $$, '42501', 'not_staff', 'or stop a weekly one');
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.edit('game', pg_temp.today() + 6, '20:00', 'one') $$, '42501', 'not_staff', 'an admin of another team can''t change it either');
select throws_ok($$ select public.set_event_cancelled(pg_temp.id('game'), true) $$, '42501', 'not_staff', 'or cancel it');
select throws_ok($$ select public.stop_series(pg_temp.id('game')) $$, '42501', 'not_staff', 'or stop it');

-- ---------- guests ----------
select throws_ok($$ select public.add_guest(pg_temp.id('game'), 'Zé') $$, 'P0001', 'game_not_found', 'someone from another team can''t add a guest');
select pg_temp.act_as(3);
select lives_ok($$ select pg_temp.keep('guest', public.add_guest(pg_temp.id('game'), '  Zé  ')) $$, 'any member can');
select results_eq($$ select name, added_by from public.event_guests $$, $$ values ('Zé'::text, pg_temp.uid(3)) $$, 'and the team sees who brought them');
select throws_ok($$ select public.add_guest(pg_temp.id('game'), ' x ') $$, '23514', null, 'a guest needs a name');
select pg_temp.act_as(5);
select is_empty($$ select 1 from public.event_guests $$, 'another team doesn''t see the guest');
select throws_ok($$ select public.remove_guest(pg_temp.id('guest')) $$, 'P0001', 'game_not_found', 'or remove them');
select pg_temp.act_as(4);
select throws_ok($$ select public.remove_guest(pg_temp.id('guest')) $$, '42501', 'not_your_guest', 'another member can''t remove them');
select pg_temp.act_as(3);
select lives_ok($$ select public.remove_guest(pg_temp.id('guest')) $$, 'whoever brought them can');
select lives_ok($$ select public.remove_guest(pg_temp.id('guest')) $$, 'and doing it twice is fine');
select pg_temp.keep('guest', public.add_guest(pg_temp.id('game'), 'Rui'));
select pg_temp.act_as(2);
select lives_ok($$ select public.remove_guest(pg_temp.id('guest')) $$, 'the captain can remove anyone''s guest');
select public.add_guest(pg_temp.id('game'), 'Convidado ' || n) from generate_series(1, 20) n;
select throws_ok($$ select public.add_guest(pg_temp.id('game'), 'Mais um') $$, 'P0001', 'too_many_guests', 'a game takes 20 guests at most');

-- ---------- cancelling ----------
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('game'), true) $$, 'the captain cancels a game');
select pg_temp.act_as(3);
select throws_ok($$ select public.set_rsvp(pg_temp.id('game'), 'going') $$, 'P0001', 'game_cancelled', 'nobody answers a cancelled game');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.edit('game', pg_temp.today() + 6, '20:00', 'one') $$, 'P0001', 'game_cancelled', 'or changes it');
select public.set_event_cancelled(pg_temp.id('game'), false);
select is((select count(*)::int from public.rsvps where event_id = pg_temp.id('game') and status is not null), 3, 'putting it back brings the answers with it');

-- ---------- every week ----------
create function pg_temp.days(event text) returns int[] language sql stable as $$
  select array_agg((starts_at at time zone 'Europe/Lisbon')::date - pg_temp.today() order by starts_at)
  from public.events where series_id = (select series_id from public.events where id = pg_temp.id(event)) $$;
select pg_temp.keep('weekly', pg_temp.new_game(3, weekly => true));
select is(pg_temp.days('weekly'), array[3, 10, 17, 24], 'a weekly game gets the next 4 weeks');
reset role;
select is(private.create_series_events(null, pg_temp.today()), 0, 'running the nightly job again adds nothing');
select is(private.create_series_events(null, pg_temp.today() + 7), 1, 'a week later it adds one more');
select pg_temp.keep('second', (select id from public.events where series_id = (select series_id from public.events where id = pg_temp.id('weekly')) order by starts_at offset 1 limit 1));
select pg_temp.keep('third', (select id from public.events where series_id = (select series_id from public.events where id = pg_temp.id('weekly')) order by starts_at offset 2 limit 1));
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('third'), 'going');
select pg_temp.act_as(2);
select pg_temp.edit('weekly', pg_temp.today() + 4, '20:00', 'one');
reset role;
select is(private.create_series_events(null, pg_temp.today()), 0, 'moving one game to another day doesn''t bring the old one back');
select is(pg_temp.days('weekly'), array[4, 10, 17, 24, 31], 'and the others stay');
select pg_temp.act_as(2);
select public.set_event_cancelled(pg_temp.id('third'), true);
select pg_temp.edit('second', pg_temp.today() + 11, '19:30', 'next');
reset role;
select is(private.create_series_events(null, pg_temp.today()), 0, 'changing this one and the next ones doesn''t leave gaps or copies');
select is(pg_temp.days('second'), array[11, 18, 25, 32], 'they all move one day');
select is(pg_temp.days('weekly'), array[4], 'the ones before don''t');
select results_eq(
  $$ select distinct (starts_at at time zone 'Europe/Lisbon')::time, min_players::int from public.events where series_id = (select series_id from public.events where id = pg_temp.id('second')) $$,
  $$ values ('19:30'::time, 12) $$, 'and get the same hour and settings');
select results_eq(
  $$ select e.status, r.status from public.events e join public.rsvps r on r.event_id = e.id where e.id = pg_temp.id('third') $$,
  $$ values ('cancelled'::text, 'going'::text) $$, 'a cancelled one stays cancelled, and answers are kept');
select pg_temp.act_as(2);
select lives_ok($$ select public.stop_series(pg_temp.id('second')) $$, 'the captain stops the weekly game');
reset role;
select is(private.create_series_events(null, pg_temp.today() + 7), 0, 'the nightly job leaves it alone');
select is(pg_temp.days('second'), array[11], 'and only the game they were looking at is left');

-- ---------- when the clocks change ----------
insert into public.event_series (id, team_id, kind, starts_on, start_time, duration_minutes, venue_id, min_players, cost_cents, deadline_hours)
  select '00000000-0000-0000-0000-00000000aaaa', pg_temp.id('team'), 'game', make_date(extract(year from now())::int + 1, 3, 15), '21:00', 60, id, 10, 0, 24
  from public.venues where team_id = pg_temp.id('team') and name = 'Campo do Bairro';
select private.create_series_events('00000000-0000-0000-0000-00000000aaaa', make_date(extract(year from now())::int + 1, 3, 15));
select results_eq(
  $$ select count(*)::int, count(distinct (starts_at at time zone 'Europe/Lisbon')::time)::int, count(distinct (starts_at at time zone 'UTC')::time)::int
     from public.events where series_id = '00000000-0000-0000-0000-00000000aaaa' $$,
  $$ values (4, 1, 2) $$, 'a 21:00 game stays at 21:00 in Portugal when summer time starts');

select results_eq($$ select schedule, active from cron.job where jobname = 'create-weekly-games' $$, $$ values ('10 3 * * *'::text, true) $$, 'the job runs every night');

-- ---------- leaving the team ----------
select pg_temp.act_as(3);
select public.leave_team(pg_temp.id('team'));
select throws_ok($$ select public.set_rsvp(pg_temp.id('game'), 'going') $$, 'P0001', 'game_not_found', 'someone who left can''t answer');
reset role;
select results_eq(
  $$ select event_id from public.rsvps where user_id = pg_temp.uid(3) $$,
  $$ values (pg_temp.id('soon')) $$, 'their answers for coming games are gone, and the past ones stay');

-- ---------- closing the team ----------
select pg_temp.act_as(5);
select lives_ok($$ select public.leave_team(pg_temp.id('other')) $$, 'closing a team works with games and pitches in it');
reset role;
set constraints all immediate;
select is_empty($$ select 1 from public.events where team_id = pg_temp.id('other') union all select 1 from public.venues where team_id = pg_temp.id('other') $$, 'and takes them with it');
select * from finish();
rollback;
