-- Alerts: who gets told what, when, and by which way (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(131);

-- On this computer there may be teams, alerts, devices and a sender already (seed.sql). These tests start without any.
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from vault.secrets where name in ('notifications_url', 'vapid_public', 'vapid_private');

-- Ana is admin, Bruno is captain, Carla, Diogo and Eva are members. Fábio is in another team.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'n' || n || '@test.local' from generate_series(1, 6) n;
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
create function pg_temp.at(day int, clock time) returns timestamptz language sql stable as
  $$ select ((now() at time zone 'Europe/Lisbon')::date + day + clock) at time zone 'Europe/Lisbon' $$;

-- The alerts go by private.clock(). Here it says whatever the test needs, `day` days from today.
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(day int, clock time) returns void language sql as
  $$ select set_config('test.now', pg_temp.at(day, clock)::text, true) $$;

create function pg_temp.new_game(day int, clock time, hours int default 24, weekly boolean default false, kind text default 'game', least_players int default 4) returns uuid language sql as
  $$ select public.create_event(pg_temp.id('team'), kind, (now() at time zone 'Europe/Lisbon')::date + day, clock, 60, 'Campo do Bairro', '', least_players, 0, hours, weekly) $$;
create function pg_temp.change(event text, day int, clock time, scope text default 'one', venue text default 'Campo do Bairro', address text default '', least_players int default 4) returns void language sql as
  $$ select public.update_event(pg_temp.id(event), (now() at time zone 'Europe/Lisbon')::date + day, clock, 60, venue, address, least_players, 0, 24, scope) $$;
/* Who has an alert of this type about this game: "Ana Bruno". */
create function pg_temp.told(event text, kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  where n.event_id = pg_temp.id(event) and n.type = kind $$;
/* When the alerts of this type about this game go out. */
create function pg_temp.goes_out(event text, kind text) returns timestamptz language sql security definer as $$
  select max(q.send_after) from public.notifications n join private.notification_queue q on q.notification_id = n.id
  where n.event_id = pg_temp.id(event) and n.type = kind $$;
/* Runs the job at that moment, then says who has a reminder of that kind. */
create function pg_temp.job(day int, clock time, event text, kind text) returns text language plpgsql security definer as $$
begin
  perform pg_temp.time_is(day, clock);
  perform private.queue_reminders();
  return pg_temp.told(event, kind);
end $$;
/* What the sender gets when it asks at this moment. */
create function pg_temp.claim() returns jsonb language sql security definer as
  $$ select private.claim_notifications(private.secret('notifications_key')) -> 'items' $$;
create function pg_temp.finish(results jsonb) returns void language sql security definer as
  $$ select private.finish_notifications(private.secret('notifications_key'), results) $$;
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.device(n int, name text) returns boolean language sql as
  $$ select public.save_push_device('https://fcm.googleapis.com/fcm/send/' || name, repeat('B', 87), repeat('a', 22), true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('team', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(2, 5) n;
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('team'), pg_temp.uid(2));
select pg_temp.act_as(6);
select public.create_team('Os Outros', 'Porto');

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('public', 'notifications', 'authenticated', array['SELECT'], 'the bell is read-only for the app');
select table_privs_are('public', 'notifications', 'anon', array[]::text[], 'and closed to logged-out visitors');
select table_privs_are('private', t, r, array[]::text[], r || ' can''t touch ' || t)
  from unnest(array['notification_queue', 'push_subscriptions']) t, unnest(array['anon', 'authenticated', 'service_role']) r;
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
       and p.proname <> all (array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) $$,
  'logged-out visitors can''t call any of our functions, besides the tournaments'' public ones');
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('authenticated', p.oid, 'execute')
       and p.proname in ('claim_notifications', 'finish_notifications', 'save_vapid_keys', 'secret', 'notify', 'wake_sender', 'queue_reminders') $$,
  'players can''t call what only the sender may');
select is(
  (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('service_role', p.oid, 'execute')),
  'claim_notifications confirm_plan_payment finish_coach_message finish_notifications refund_plan_payment save_plan_session save_vapid_keys start_coach_message', 'and the server functions only their own eight');
select throws_ok($$ select private.claim_notifications('wrong') $$, '42501', 'not_allowed', 'the sender needs the right key');
select throws_ok($$ select private.claim_notifications(null) $$, '42501', 'not_allowed', 'no key is not the right key');
select throws_ok($$ select private.finish_notifications('wrong', '[]') $$, '42501', 'not_allowed', 'also to say how it went');
select throws_ok($$ select private.save_vapid_keys('wrong', 'a', 'b') $$, '42501', 'not_allowed', 'and to save the key pair');
select ok(length(private.secret('notifications_key')) = 64, 'the key was made when the database was');
select is((select count(*)::int from cron.job where jobname in ('send-notifications', 'clean-notifications') and active), 2, 'both jobs are scheduled');

-- ---------- quiet hours, in Portugal ----------
select is(private.next_awake('2026-07-10 21:59+00'), '2026-07-10 21:59+00', 'at 22:59 an alert goes out');
select is(private.next_awake('2026-07-10 22:00+00'), '2026-07-11 08:00+00', 'at 23:00 it waits for 09:00');
select is(private.next_awake('2026-07-11 07:59+00'), '2026-07-11 08:00+00', 'and still at 08:59');
select is(private.next_awake('2026-07-11 08:00+00'), '2026-07-11 08:00+00', 'at 09:00 it goes out');
select is(private.next_awake('2026-10-24 23:30+00'), '2026-10-25 09:00+00', 'the night the clocks change, 09:00 is still 09:00');
select is(private.alert_time('2026-12-10 23:30+00', '2026-12-11 02:30+00'), '2026-12-10 22:00+00', 'a reminder that can''t wait for the morning goes out the evening before');
select is(private.alert_time('2026-12-11 02:00+00', '2026-12-11 05:00+00'), '2026-12-10 22:00+00', 'also when it was due after midnight');
select is(private.alert_time('2026-12-11 07:00+00', '2026-12-11 10:00+00'), '2026-12-11 09:00+00', 'with an hour to spare, it waits');

-- ---------- a new game ----------
select pg_temp.act_as(1);
select pg_temp.keep('game', pg_temp.new_game(5, '21:00'));
select is(pg_temp.told('game', 'event_created'), 'Bruno Carla Diogo Eva', 'a new game tells everyone except whoever booked it');
select is(pg_temp.goes_out('game', 'event_created'), pg_temp.at(0, '12:00'), 'right away');
select pg_temp.act_as(3);
select results_eq(
  $$ select type, payload ->> 'team', payload ->> 'venue', (payload ->> 'starts_at')::timestamptz, (payload -> 'weekly')::text, read_at is null from public.notifications $$,
  $$ values ('event_created', 'Quintas FC', 'Campo do Bairro', pg_temp.at(5, '21:00'), 'false', true) $$,
  'each player sees their own alert, with what the text needs');
select pg_temp.act_as(6);
select is_empty('select 1 from public.notifications', 'and nobody else''s');
select pg_temp.act_as(2);
select pg_temp.keep('weekly', pg_temp.new_game(6, '21:00', 24, true));
select is((select count(*)::int from public.events where series_id is not null) > 1, true, 'a weekly game books several');
reset role;
select is((select count(*)::int from public.notifications where type = 'event_created' and payload @> '{"weekly": true}'), 4, 'but tells each person once');
select is(private.create_series_events(null, private.lisbon_today() + 7) > 0, true, 'the nightly job adds the next week');
select is((select count(*)::int from public.notifications where type = 'event_created'), 8, 'without telling anyone');
select pg_temp.time_is(0, '23:30');
select pg_temp.act_as(1);
select pg_temp.keep('late', pg_temp.new_game(3, '21:00'));
select is(pg_temp.goes_out('late', 'event_created'), pg_temp.at(1, '09:00'), 'a game booked at 23:30 is announced at 09:00');
select is(pg_temp.told('late', 'event_created'), 'Bruno Carla Diogo Eva', 'though the bell shows it at once');

-- ---------- cancelled, and back on ----------
select public.set_event_cancelled(pg_temp.id('late'), true);
select is(pg_temp.told('late', 'event_created') || pg_temp.told('late', 'event_cancelled'), '', 'cancelled before anyone was told: nobody hears about either');
select pg_temp.clear();
select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('game'), 'not_going');
select pg_temp.act_as(4);
select public.set_rsvp(pg_temp.id('game'), 'going');
select pg_temp.act_as(2);
select public.set_event_cancelled(pg_temp.id('game'), true);
select is(pg_temp.told('game', 'event_cancelled'), 'Ana Diogo Eva', 'a cancelled game tells the team, except who cancelled and who wasn''t going');
select is(pg_temp.goes_out('game', 'event_cancelled'), pg_temp.at(0, '12:00'), 'right away');
select public.set_event_cancelled(pg_temp.id('game'), true);
select is((select count(*)::int from pg_temp.claim() i, jsonb_array_elements(i) x where x ->> 'type' = 'event_cancelled'), 3, 'cancelling twice tells people once');
select public.set_event_cancelled(pg_temp.id('game'), false);
select is(pg_temp.told('game', 'event_restored'), 'Ana Diogo Eva', 'and they hear if it''s back on');
select pg_temp.clear();
select pg_temp.time_is(4, '23:30');
select public.set_event_cancelled(pg_temp.id('game'), true);
select is(pg_temp.goes_out('game', 'event_cancelled'), pg_temp.at(5, '09:00'), 'at night, a game for the next evening waits for 09:00');
select public.set_event_cancelled(pg_temp.id('game'), false);
select is(pg_temp.told('game', 'event_cancelled') || pg_temp.told('game', 'event_restored'), '', 'and undoing it before then leaves nothing to say');
select public.set_event_cancelled(pg_temp.id('game'), true);
select pg_temp.act_as(4);
select public.read_notifications(pg_temp.id('game'));
select pg_temp.act_as(2);
select public.set_event_cancelled(pg_temp.id('game'), false);
select is(pg_temp.told('game', 'event_restored'), 'Diogo', 'except to who had already seen it in the app');
select pg_temp.clear();
select pg_temp.keep('early', pg_temp.new_game(5, '10:30'));
select pg_temp.clear();
select public.set_event_cancelled(pg_temp.id('early'), true);
select is(pg_temp.goes_out('early', 'event_cancelled'), pg_temp.at(4, '23:30'), 'but a game early that morning can''t wait');
select pg_temp.keep('eleven', pg_temp.new_game(5, '11:00'));
select pg_temp.clear();
select public.set_event_cancelled(pg_temp.id('eleven'), true);
select is(pg_temp.goes_out('eleven', 'event_cancelled'), pg_temp.at(5, '09:00'), 'one at 11:00 can');

-- ---------- another time, or another pitch ----------
select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(2);
select pg_temp.keep('moved', pg_temp.new_game(6, '21:00'));
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('moved'), 'not_going');
select pg_temp.act_as(4);
select public.set_rsvp(pg_temp.id('moved'), 'going');
select pg_temp.clear();
select pg_temp.act_as(2);
select pg_temp.change('moved', 6, '22:00');
select is(pg_temp.told('moved', 'event_changed'), 'Ana Carla Diogo Eva', 'another time tells the team, also who wasn''t going, except who changed it');
select is(pg_temp.goes_out('moved', 'event_changed'), pg_temp.at(0, '12:00'), 'right away');
reset role;
select results_eq($$ select distinct (payload ->> 'was_starts_at')::timestamptz, (payload ->> 'starts_at')::timestamptz, payload ->> 'weekly' from public.notifications $$,
  $$ values (pg_temp.at(6, '21:00'), pg_temp.at(6, '22:00'), 'false') $$, 'with the time it was and the time it is');
select pg_temp.act_as(2);
select is(pg_temp.claim(), '[]'::jsonb, 'days ahead, people without notifications on only see it in the bell');
select pg_temp.clear();
select pg_temp.change('moved', 6, '22:00', least_players => 6);
select pg_temp.change('moved', 6, '22:00', address => 'Rua Certa, 3');
select is(pg_temp.told('moved', 'event_changed'), '', 'another minimum, or the pitch''s address put right, tells nobody');
select pg_temp.change('moved', 6, '22:00', venue => 'Campo Novo');
select is(pg_temp.told('moved', 'event_changed'), 'Ana Diogo Eva', 'another pitch tells the team, except who isn''t going anyway');

-- At night: one alert in the morning, about where it ended up.
select pg_temp.clear();
select pg_temp.time_is(0, '23:30');
select pg_temp.change('moved', 6, '20:00', venue => 'Campo Novo');
select pg_temp.change('moved', 6, '19:00', venue => 'Campo Novo');
select is(pg_temp.told('moved', 'event_changed'), 'Ana Carla Diogo Eva', 'changed twice at night: one alert each,');
reset role;
select results_eq($$ select distinct (n.payload ->> 'was_starts_at')::timestamptz, (n.payload ->> 'starts_at')::timestamptz, q.send_after, q.expires_at
    from public.notifications n join private.notification_queue q on q.notification_id = n.id $$,
  $$ values (pg_temp.at(6, '22:00'), pg_temp.at(6, '19:00'), pg_temp.at(1, '09:00'), pg_temp.at(6, '19:00')) $$, 'at 09:00, from what they knew to how it is now');
select pg_temp.act_as(1);
select pg_temp.change('moved', 6, '18:00', venue => 'Campo Novo');
select is(pg_temp.told('moved', 'event_changed'), 'Bruno Carla Diogo Eva', 'whoever makes the last change is told no more, and the one before is');
select pg_temp.change('moved', 6, '22:00', venue => 'Campo Novo');
select is(pg_temp.told('moved', 'event_changed'), 'Bruno', 'back to what people knew: nothing to tell them. Bruno had put it at 19:00');
select pg_temp.clear();
select pg_temp.keep('fresh', pg_temp.new_game(7, '21:00'));
select pg_temp.change('fresh', 7, '20:00');
select is(pg_temp.told('fresh', 'event_created') || '/' || pg_temp.told('fresh', 'event_changed'), 'Bruno Carla Diogo Eva/', 'changed before anyone heard of it: still only a new game,');
reset role;
select is((select distinct (payload ->> 'starts_at')::timestamptz from public.notifications), pg_temp.at(7, '20:00'), 'at the right time');

-- A weekly game: people hear once, not once per week.
select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('series', pg_temp.new_game(8, '21:00', weekly => true));
select pg_temp.clear();
select pg_temp.change('series', 9, '20:00', 'next');
select is(pg_temp.told('series', 'event_changed'), 'Bruno Carla Diogo Eva', 'the next ones too: the team hears about the first,');
reset role;
select results_eq('select count(*)::int, bool_and((payload ->> ''weekly'')::boolean) from public.notifications', $$ values (4, true) $$, 'and that the others go with it');

-- Within a day it's worth an email, also when it was today and no longer is.
select pg_temp.act_as(1);
select pg_temp.keep('today', pg_temp.new_game(1, '11:00'));
select pg_temp.clear();
select pg_temp.change('today', 4, '21:00');
select is((select string_agg(x ->> 'email', ' ' order by x ->> 'email') from jsonb_array_elements(pg_temp.claim()) x),
  'n2@test.local n3@test.local n4@test.local n5@test.local', 'a game less than 24 hours away that changes goes by email');
select pg_temp.clear();
select pg_temp.change('today', 4, '20:00');
select is(pg_temp.claim(), '[]'::jsonb, 'and not once it''s days away');
reset role;
delete from public.events where id in (pg_temp.id('moved'), pg_temp.id('fresh'), pg_temp.id('today')) or series_id = (select series_id from public.events where id = pg_temp.id('series'));
select pg_temp.clear();

-- ---------- reminders: 24 and 3 hours before answers close ----------
-- The game is on day 5 at 21:00 and answers close on day 4 at 21:00. Carla and Diogo have answered.
select is(pg_temp.job(3, '20:55', 'game', 'reminder_first'), '', 'nothing before the 24 hours');
select is(pg_temp.job(3, '21:00', 'game', 'reminder_first'), 'Ana Bruno Eva', 'at 24 hours, only who hasn''t answered');
select is(pg_temp.job(3, '21:05', 'game', 'reminder_first'), 'Ana Bruno Eva', 'the next run adds nobody');
reset role;
select is((select count(*)::int from public.notifications where event_id = pg_temp.id('game')), 3, 'or anything');
select pg_temp.act_as(5);
select public.set_rsvp(pg_temp.id('game'), 'maybe');
select is(pg_temp.job(4, '17:55', 'game', 'reminder_last'), '', 'nothing just before the 3 hours');
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('game'), null);
select is(pg_temp.job(4, '18:00', 'game', 'reminder_last'), 'Ana Bruno Carla', 'at 3 hours, who still hasn''t, or took it back');
select is(pg_temp.goes_out('game', 'reminder_last'), pg_temp.at(4, '18:00'), 'right away');
reset role;
select results_eq($$ select distinct q.expires_at from public.notifications n join private.notification_queue q on q.notification_id = n.id where n.type = 'reminder_last' $$,
  $$ values (pg_temp.at(4, '21:00')) $$, 'and never after answers close');

-- Answers that close early in the morning.
select pg_temp.clear();
select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('morning', pg_temp.new_game(9, '12:30', 3));  -- close at 09:30
select pg_temp.clear();
select is(pg_temp.job(8, '09:30', 'morning', 'reminder_first'), 'Ana Bruno Carla Diogo Eva', 'answers close at 09:30: the first reminder at 09:30 the day before');
select is(pg_temp.job(8, '21:55', 'morning', 'reminder_last'), '', 'the last one would be at 06:30,');
select is(pg_temp.job(8, '22:00', 'morning', 'reminder_last'), 'Ana Bruno Carla Diogo Eva', 'so it goes out at 22:00 the evening before');
select pg_temp.clear();
select is(pg_temp.job(8, '23:00', 'morning', 'reminder_last'), '', 'the job sends nothing at night');

-- Booked at the last minute.
select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('soon', pg_temp.new_game(12, '21:00'));  -- close on day 11 at 21:00
select pg_temp.clear();
reset role;
update public.events set created_at = pg_temp.at(10, '22:00') where id = pg_temp.id('soon');
select is(pg_temp.job(10, '22:05', 'soon', 'reminder_first'), '', 'booked after the first reminder was due: no first reminder');
select is(pg_temp.job(11, '18:00', 'soon', 'reminder_last'), 'Ana Bruno Carla Diogo Eva', 'only the last');
select pg_temp.clear();
update public.events set created_at = pg_temp.at(11, '18:30') where id = pg_temp.id('soon');
select is(pg_temp.job(11, '18:35', 'soon', 'reminder_last'), '', 'booked after both were due: the new-game alert was enough');
update public.events set created_at = pg_temp.at(1, '12:00') where id = pg_temp.id('soon');
select pg_temp.time_is(11, '17:30');
select pg_temp.act_as(4);
select public.save_push_device('https://fcm.googleapis.com/fcm/send/first', repeat('B', 87), repeat('a', 22));
select pg_temp.act_as(1);
select results_eq($$ select * from public.remind_event(pg_temp.id('soon')) $$, $$ values (4, 3, pg_temp.at(11, '17:30')) $$, '"Lembrar" tells whoever hasn''t answered, right away, and says how many have no notifications on');
select is(pg_temp.told('soon', 'reminder_manual'), 'Bruno Carla Diogo Eva', 'except who tapped it');
select is(pg_temp.job(11, '18:00', 'soon', 'reminder_last'), 'Ana', 'nobody gets two reminders in a row');
select is(pg_temp.job(11, '19:35', 'soon', 'reminder_last'), 'Ana Bruno Carla Diogo Eva', 'the last one comes 2 hours later');

-- ---------- "Lembrar" ----------
select pg_temp.time_is(11, '20:00');
select pg_temp.act_as(2);
select throws_ok($$ select public.remind_event(pg_temp.id('soon')) $$, 'P0001', 'reminded_recently', 'once every 12 hours per game, whoever taps it');
select pg_temp.time_is(12, '05:30');
select results_eq($$ select * from public.remind_event(pg_temp.id('soon')) $$, $$ values (4, 3, pg_temp.at(12, '09:00')) $$, 'at night it waits for 09:00, and says so');
select pg_temp.act_as(3);
select throws_ok($$ select public.remind_event(pg_temp.id('soon')) $$, '42501', 'not_staff', 'a plain member can''t');
select pg_temp.act_as(6);
select throws_ok($$ select public.remind_event(pg_temp.id('soon')) $$, '42501', 'not_staff', 'nor someone from another team');
select pg_temp.act_as(1);
select throws_ok($$ select public.remind_event(pg_temp.id('early')) $$, 'P0001', 'game_cancelled', 'not for a cancelled game');
select pg_temp.time_is(9, '02:00');
select pg_temp.keep('dawn', pg_temp.new_game(9, '08:00', 0));
select throws_ok($$ select public.remind_event(pg_temp.id('dawn')) $$, 'P0001', 'quiet_hours', 'not at night for a game before 09:00');
select pg_temp.act_as(n), public.set_rsvp(pg_temp.id('weekly'), 'going') from generate_series(2, 5) n;
select pg_temp.time_is(1, '12:00');
select pg_temp.act_as(1);
select throws_ok($$ select public.remind_event(pg_temp.id('weekly')) $$, 'P0001', 'nobody_to_remind', 'not when only who taps it is missing');

-- ---------- not enough players when answers close ----------
select pg_temp.time_is(0, '12:00');
select pg_temp.keep('short', pg_temp.new_game(16, '21:00', 24, false, 'training'));  -- 4 at least, close on day 15 at 21:00
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('short'), 'going');
select public.add_guest(pg_temp.id('short'), 'Zé');
select pg_temp.clear();
select is(pg_temp.job(15, '20:55', 'short', 'players_missing'), '', 'nothing while answers are open');
select is(pg_temp.job(15, '21:00', 'short', 'players_missing'), 'Ana Bruno', 'when they close, the captain and the admin know it''s short');
reset role;
select results_eq($$ select distinct payload ->> 'going', payload ->> 'min', payload ->> 'kind' from public.notifications where type = 'players_missing' and event_id = pg_temp.id('short') $$,
  $$ values ('2', '4', 'training') $$, 'counting guests');
select is(pg_temp.job(16, '12:00', 'short', 'players_missing'), 'Ana Bruno', 'only once');
select pg_temp.clear();
select pg_temp.act_as(4);
select public.set_rsvp(pg_temp.id('short'), 'going');
select pg_temp.act_as(5);
select public.set_rsvp(pg_temp.id('short'), 'going');
select is(pg_temp.job(16, '12:05', 'short', 'players_missing'), '', 'with enough players there''s nothing to say');
select public.set_rsvp(pg_temp.id('short'), 'not_going');
select is(pg_temp.job(16, '12:10', 'short', 'players_missing'), 'Ana Bruno', 'until someone drops out');
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('team'), pg_temp.uid(1));
select pg_temp.time_is(0, '12:00');
select pg_temp.keep('open', pg_temp.new_game(17, '21:00', 0));
select pg_temp.clear();
select is(pg_temp.job(17, '17:55', 'open', 'players_missing'), '', 'when answers stay open until the start,');
select is(pg_temp.job(17, '18:00', 'open', 'players_missing'), 'Ana', 'it goes out 3 hours before, once for someone who is both');

-- ---------- devices ----------
reset role;
delete from private.push_subscriptions;
select pg_temp.clear();
select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(3);
select throws_ok(format('select public.save_push_device(%L, repeat(''B'', 87), repeat(''a'', 22))', u), 'P0001', 'push_not_supported', 'no notifications through ' || u)
  from unnest(array['https://evil.test/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com@evil.test/x']) u;
select lives_ok(format('select public.save_push_device(%L, repeat(''B'', 87), repeat(''a'', 22))', u), 'but yes through ' || split_part(u, '/', 3))
  from unnest(array['https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) u;
reset role;
delete from private.push_subscriptions;
select pg_temp.clear();
select pg_temp.act_as(3);
select pg_temp.device(3, 'phone');
select pg_temp.device(3, 'phone');
reset role;
select is((select count(*)::int from public.notifications where type = 'push_on' and read_at is not null), 1, 'turning it on sends one message to show it works');
select pg_temp.clear();
select pg_temp.act_as(3);
select is(public.save_push_device('https://fcm.googleapis.com/fcm/send/phone', repeat('B', 87), repeat('a', 22)), true, 'the app confirms it on every open');
reset role;
select is((select count(*)::int from public.notifications), 0, 'quietly');
select pg_temp.act_as(4);
select pg_temp.device(4, 'phone');
reset role;
select results_eq('select user_id from private.push_subscriptions', $$ values (pg_temp.uid(4)) $$, 'a shared phone belongs to whoever is logged in');
select pg_temp.act_as(3);
select public.forget_push_device('https://fcm.googleapis.com/fcm/send/phone');
reset role;
select is((select count(*)::int from private.push_subscriptions), 1, 'and only they can turn it off');
select pg_temp.act_as(3);
select pg_temp.device(3, 'd' || n) from generate_series(1, 12) n;
reset role;
select is((select count(*)::int from private.push_subscriptions where user_id = pg_temp.uid(3)), 10, '10 devices each');
delete from private.push_subscriptions where endpoint !~ '/(phone|d12)$';

-- ---------- sending: Carla and Diogo by push, the others by email ----------
update public.profiles set email_alerts = false where id = pg_temp.uid(5);
select pg_temp.clear();
select pg_temp.act_as(1);
select pg_temp.keep('send', pg_temp.new_game(8, '21:00'));
reset role;
update private.push_subscriptions set created_at = pg_temp.at(0, '09:00') where endpoint like '%/phone';
update private.push_subscriptions set created_at = pg_temp.at(0, '11:55') where endpoint like '%/d12';
create temp table claimed as select x from jsonb_array_elements(pg_temp.claim()) x;
reset role;
select results_eq(
  $$ select p.display_name, jsonb_array_length(x -> 'devices'), x ->> 'email' from claimed join public.notifications n on n.id = (x ->> 'id')::uuid join public.profiles p on p.id = n.user_id order by 1 $$,
  $$ values ('Bruno', 0, 'n2@test.local'), ('Carla', 1, null), ('Diogo', 1, null) $$,
  'push to who has it, email to who doesn''t, and only the bell for who turned emails off');
select is(pg_temp.claim(), '[]'::jsonb, 'what''s being sent isn''t handed out twice');
select pg_temp.finish((select jsonb_agg(case
    when x ->> 'email' is not null then jsonb_build_object('id', x ->> 'id', 'outcome', 'email')
    when x -> 'devices' -> 0 ->> 'endpoint' like '%phone' then jsonb_build_object('id', x ->> 'id', 'outcome', 'no_push', 'gone', jsonb_build_array(x -> 'devices' -> 0 ->> 'id'))
    else jsonb_build_object('id', x ->> 'id', 'outcome', 'retry', 'error', '503') end) from claimed));
select results_eq('select gone_at is not null from private.push_subscriptions order by endpoint', 'values (false), (true)', 'a device that no longer exists gets nothing more');
select pg_temp.act_as(4);
select is(pg_temp.device(4, 'phone'), false, 'and the app is told to get a new address');
reset role;
select results_eq($$ select x ->> 'email' from jsonb_array_elements(pg_temp.claim()) x $$, $$ values ('n4@test.local') $$, 'and its owner gets an email instead');
select pg_temp.time_is(0, '12:06');
select results_eq($$ select x -> 'devices' -> 0 ->> 'endpoint' from jsonb_array_elements(pg_temp.claim()) x where x ->> 'email' is null $$,
  $$ values ('https://fcm.googleapis.com/fcm/send/d12') $$, 'a push that failed is tried again 5 minutes later');
select pg_temp.finish((select jsonb_agg(jsonb_build_object('id', q.notification_id, 'outcome', 'no_push', 'gone', jsonb_build_array(s.id)))
  from private.notification_queue q, private.push_subscriptions s where q.done_at is null and q.leased_until is not null and s.endpoint like '%/d12'));
select is((select gone_at from private.push_subscriptions where endpoint like '%/d12'), null, 'a phone that signed up minutes ago isn''t written off: Google may not know it yet');

-- A push that fails just before the quiet hours must not be tried again during them.
reset role;
update private.push_subscriptions set gone_at = null;
select pg_temp.time_is(0, '22:58');
select pg_temp.clear();
select pg_temp.act_as(1);
select pg_temp.keep('late', pg_temp.new_game(8, '20:00'));
select pg_temp.keep('early', pg_temp.new_game(1, '10:00'));
reset role;
select pg_temp.clear();
select pg_temp.act_as(1);
select public.set_event_cancelled(pg_temp.id('late'), true);
select public.set_event_cancelled(pg_temp.id('early'), true);
reset role;
create temp table evening as select x from jsonb_array_elements(pg_temp.claim()) x;
select ok((select count(*) from evening) > 0, 'two games are cancelled at 22:58 and the pushes fail');
select pg_temp.finish((select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'outcome', 'retry', 'error', '503')) from evening));
select pg_temp.time_is(0, '23:04');
create temp table night as select x from jsonb_array_elements(pg_temp.claim()) x;
select results_eq($$ select distinct (x ->> 'event_id')::uuid from night $$, $$ values (pg_temp.id('early')) $$, 'at night only the one that starts before 11:00 is tried again');
select is((select count(*)::int from private.notification_queue q join public.notifications n on n.id = q.notification_id
  where n.event_id = pg_temp.id('late') and q.done_at is null and q.send_after <> pg_temp.at(1, '09:00')), 0, 'the other waits for 09:00');
select pg_temp.time_is(1, '09:00');
select ok(exists (select 1 from jsonb_array_elements(pg_temp.claim()) x where (x ->> 'event_id')::uuid = pg_temp.id('late')), 'and goes out then');

-- Things change between writing an alert and sending it.
select pg_temp.clear();
select is(pg_temp.job(7, '18:00', 'send', 'reminder_last'), 'Ana Bruno Carla Diogo Eva', 'a reminder is about to go out to everyone');
select pg_temp.act_as(3);
select public.set_rsvp(pg_temp.id('send'), 'going');
select pg_temp.act_as(4);
select public.leave_team(pg_temp.id('team'));
create temp table sent as select x ->> 'email' as email from jsonb_array_elements(pg_temp.claim()) x;
select results_eq('select email from sent order by 1', array['n1@test.local', 'n2@test.local'], 'but not to who has just answered, or left the team');
select is(pg_temp.told('send', 'reminder_last'), 'Ana Bruno Eva', 'and it goes from their bell too');
reset role;
select pg_temp.time_is(7, '21:01');
update private.notification_queue set done_at = null, outcome = null, leased_until = null;
select is(pg_temp.claim(), '[]'::jsonb, 'nothing goes out after its time');

-- The daily limit on emails.
insert into public.notifications (user_id, type) select pg_temp.uid(1), 'event_created' from generate_series(1, 59);
insert into private.notification_queue (notification_id, send_after, expires_at, done_at, outcome)
  select id, now(), now(), pg_temp.at(7, '20:00'), 'email' from public.notifications where event_id is null and type = 'event_created';
update private.notification_queue q set done_at = null, outcome = null, expires_at = pg_temp.at(8, '12:00') from public.notifications n where n.id = q.notification_id and n.type = 'reminder_last';
select is((select jsonb_array_length(pg_temp.claim())), 1, 'after 60 emails in a day the rest stay in the bell, so login codes always fit');

-- ---------- the bell ----------
select pg_temp.act_as(1);
select public.read_notifications(pg_temp.id('send'));
select is((select count(*)::int from public.notifications where read_at is null and event_id is not null), 0, 'opening a game marks its alerts as read');
select is((select count(*)::int from public.notifications where read_at is null), 59, 'and leaves the others');
select public.read_notifications();
select is((select count(*)::int from public.notifications where read_at is null), 0, 'opening the bell marks them all');
reset role;
select is((select count(*)::int from public.notifications where read_at is null) > 0, true, 'but only mine');

-- ---------- without a sender, or with one that breaks ----------
delete from vault.secrets where name = 'notifications_url';
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.new_game(20, '21:00') $$, 'games are booked even where the sender isn''t set up');
reset role;
select is((select count(*)::int from net.http_request_queue), 0, 'and nothing is called');
select vault.create_secret('http://sender.test/', 'notifications_url');
select pg_temp.act_as(1);
select pg_temp.new_game(21, '21:00');
reset role;
select is((select count(*)::int from net.http_request_queue where url = 'http://sender.test/' and headers ->> 'x-notifications-key' = private.secret('notifications_key')), 1, 'where it is, it''s called with its key');

select * from finish();
rollback;
