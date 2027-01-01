-- Polls: who can ask, vote and remind, when they close, and who gets told (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(88);

-- On this computer there may be teams, alerts, devices and a sender already. These tests start without any.
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from vault.secrets where name = 'notifications_url';

-- Ana is admin, Bruno is captain, Carla, Diogo and Eva are members. Fábio is in another team.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 6) n;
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
-- Fixed winter days, when Portugal and UTC have the same time: day 0 is 1 February 2027.
create function pg_temp.at(day int, clock time) returns timestamptz language sql stable as
  $$ select (date '2027-02-01' + day + clock) at time zone 'Europe/Lisbon' $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(day int, clock time) returns void language sql as
  $$ select set_config('test.now', pg_temp.at(day, clock)::text, true) $$;

create function pg_temp.new_poll(question text, days int, team text default 'team') returns uuid language sql as
  $$ select public.create_poll(pg_temp.id(team), question, array['Sexta', 'Sábado', 'Não posso'], days) $$;
create function pg_temp.option(poll text, pos int) returns uuid language sql security definer as
  $$ select id from public.poll_options where poll_id = pg_temp.id(poll) and position = pos $$;
/* Votes for the option in that place, or takes the vote back. Returns the place that counts now. */
create function pg_temp.vote(poll text, pos int, age double precision default 0) returns int language sql as
  $$ select (select o.position::int from public.poll_options o where o.id = v.option_id) from public.vote_poll(pg_temp.id(poll), pg_temp.option(poll, pos), age) v $$;
/* Who has an alert of this type about this poll: "Ana Bruno". */
create function pg_temp.told(poll text, kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  where n.poll_id = pg_temp.id(poll) and n.type = kind $$;
create function pg_temp.goes_out(poll text, kind text) returns timestamptz language sql security definer as $$
  select max(q.send_after) from public.notifications n join private.notification_queue q on q.notification_id = n.id
  where n.poll_id = pg_temp.id(poll) and n.type = kind $$;
/* Runs the job at that moment, then says who has the reminder. */
create function pg_temp.job(day int, clock time, poll text) returns text language plpgsql security definer as $$
begin
  perform pg_temp.time_is(day, clock);
  perform private.queue_poll_reminders();
  return pg_temp.told(poll, 'poll_reminder');
end $$;
create function pg_temp.claim() returns jsonb language sql security definer as
  $$ select private.claim_notifications(private.secret('notifications_key')) -> 'items' $$;
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.notifications $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('team', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(2, 5) n;
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('team'), pg_temp.uid(2));
select pg_temp.act_as(6);
select pg_temp.keep('other', public.create_team('Os Outros', 'Porto'));
select pg_temp.keep('foreign', pg_temp.new_poll('Que cor?', 3, 'other'));

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('public', t, 'authenticated', array['SELECT'], t || ' is read-only for the app')
  from unnest(array['polls', 'poll_options', 'poll_votes']) t;
select table_privs_are('public', t, 'anon', array[]::text[], t || ' is closed to logged-out visitors')
  from unnest(array['polls', 'poll_options', 'poll_votes']) t;
select is((select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 0, 'every table checks who is reading');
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
  'the app can only call the functions meant for it, not the helpers behind them');
select is(
  (select string_agg(p.proname, ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('service_role', p.oid, 'execute')),
  'claim_notifications confirm_plan_payment finish_coach_message finish_notifications refund_plan_payment save_plan_session save_vapid_keys start_coach_message', 'the server functions have only their own eight');
select is((select command from cron.job where jobname = 'send-notifications'),
  ' select private.queue_reminders(), private.queue_poll_reminders(), private.queue_expense_reminders(), private.queue_plan_reminders(), private.queue_result_reminders(), private.wake_sender() ', 'one job looks after games, polls, payments, plans and results');

-- ---------- asking ----------
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.new_poll('Jantar?', 2) $$, '42501', 'not_staff', 'a member can''t create a poll');
select pg_temp.act_as(6);
select throws_ok($$ select pg_temp.new_poll('Jantar?', 2) $$, '42501', 'not_staff', 'nor can the captain of another team');
select pg_temp.act_as(2);
select lives_ok($$ select pg_temp.keep('poll', pg_temp.new_poll('  Jantar da equipa: que dia?  ', 3)) $$, 'the captain can');
select results_eq($$ select question, closes_at, created_by from public.polls where id = pg_temp.id('poll') $$,
  $$ values ('Jantar da equipa: que dia?', pg_temp.at(3, '12:00'), pg_temp.uid(2)) $$, 'it closes that many days later, at the same time of day');
select results_eq($$ select label, position::int from public.poll_options where poll_id = pg_temp.id('poll') order by position $$,
  $$ values ('Sexta', 1), ('Sábado', 2), ('Não posso', 3) $$, 'the options keep their order');
select throws_ok($$ select public.create_poll(pg_temp.id('team'), 'Sim?', array['Sim'], 2) $$, '23514', 'bad_poll', 'one option isn''t a choice');
select throws_ok($$ select public.create_poll(pg_temp.id('team'), 'Sim?', array['1','2','3','4','5','6','7'], 2) $$, '23514', 'bad_poll', 'seven are too many');
select lives_ok($$ select public.create_poll(pg_temp.id('team'), 'Quantos?', array['1','2','3','4','5','6'], 30) $$, 'six are fine, and so are 30 days');
select throws_ok($$ select public.create_poll(pg_temp.id('team'), 'Sim?', array['Sim', ' sim '], 2) $$, '23514', 'bad_poll', 'two equal options would split the vote');
select throws_ok($$ select public.create_poll(pg_temp.id('team'), 'Sim?', array['Sim', '  '], 2) $$, '23514', null, 'an option can''t be empty');
select throws_ok($$ select public.create_poll(pg_temp.id('team'), 'Sim?', null, 2) $$, '23514', 'bad_poll', 'nor missing');
select throws_ok($$ select public.create_poll(pg_temp.id('team'), ' ? ', array['Sim', 'Não'], 2) $$, '23514', null, 'the question can''t be empty');
select throws_ok(format('select public.create_poll(pg_temp.id(''team''), ''Sim?'', array[''Sim'', ''Não''], %s)', coalesce(d::text, 'null')), '23514', 'bad_poll', 'it can''t close in ' || coalesce(d::text, 'no') || ' days')
  from unnest(array[0, 31, null]) d;

-- ---------- reading ----------
select pg_temp.act_as(5);
select is((select count(*)::int from public.polls where team_id = pg_temp.id('team')), 2, 'every member sees the team''s polls');
select is((select count(*)::int from public.polls where team_id = pg_temp.id('other')) + (select count(*)::int from public.poll_options where team_id = pg_temp.id('other')), 0, 'and nothing of another team''s');
select pg_temp.act_as(6);
select is((select count(*)::int from public.polls where team_id = pg_temp.id('team')) + (select count(*)::int from public.poll_options where team_id = pg_temp.id('team')), 0, 'which works both ways');

-- ---------- voting ----------
select pg_temp.act_as(3);
select is(pg_temp.vote('poll', 1), 1, 'a member votes');
select pg_temp.time_is(0, '12:30');
select is(pg_temp.vote('poll', 2), 2, 'and can change the vote');
select is((select count(*)::int from public.poll_votes where poll_id = pg_temp.id('poll')), 1, 'which is still one vote');
select is(pg_temp.vote('poll', 1, 900), 2, 'an older tap that arrives late doesn''t replace a newer one');
select pg_temp.time_is(0, '13:00');
select is(pg_temp.vote('poll', 3, 60), 3, 'a newer one does, even if it took a minute to arrive');
select results_eq($$ select answered_at from public.poll_votes where poll_id = pg_temp.id('poll') $$, $$ values (pg_temp.at(0, '12:59')) $$, 'it counts from the tap');
select is(pg_temp.vote('poll', null), null, 'a vote can be taken back');
select is(pg_temp.vote('poll', 1, 600), null, 'and an older one doesn''t bring it back');
select is(pg_temp.vote('poll', 1, -99999), 1, 'a tap can''t come from the future');
select results_eq($$ select answered_at from public.poll_votes where poll_id = pg_temp.id('poll') $$, $$ values (pg_temp.at(0, '13:00')) $$, 'it counts from now');
select throws_ok($$ select public.vote_poll(pg_temp.id('poll'), pg_temp.option('foreign', 1)) $$, 'P0001', 'poll_not_found', 'an option of another poll isn''t accepted');
select throws_ok($$ select public.vote_poll(pg_temp.id('foreign'), pg_temp.option('foreign', 1)) $$, 'P0001', 'poll_not_found', 'nor a vote in another team''s poll');
select throws_ok($$ select public.vote_poll(gen_random_uuid(), null) $$, 'P0001', 'poll_not_found', 'a poll that doesn''t exist gets the same reply');
select throws_ok($$ insert into public.poll_votes (poll_id, user_id, team_id, answered_at) values (pg_temp.id('poll'), pg_temp.uid(4), pg_temp.id('team'), now()) $$, '42501', null, 'nobody votes for someone else');
select pg_temp.act_as(6);
select is((select count(*)::int from public.poll_votes), 0, 'another team sees no votes');
select pg_temp.act_as(4);
select is((select count(*)::int from public.poll_votes where option_id = pg_temp.option('poll', 1) and user_id = pg_temp.uid(3)), 1, 'the whole team sees who voted for what');
reset role;
select throws_ok($$ update public.poll_votes set option_id = pg_temp.option('foreign', 1) $$, '23503', null, 'and the table itself refuses an option from another poll');

-- ---------- news of a poll ----------
select is(pg_temp.told('poll', 'poll_created'), 'Ana Carla Diogo Eva', 'everyone but the author hears about it');
select is(pg_temp.goes_out('poll', 'poll_created'), pg_temp.at(0, '12:00'), 'right away in the daytime');
select results_eq($$ select distinct payload ->> 'question', (payload ->> 'closes_at')::timestamptz, (payload ->> 'starts_at')::timestamptz, team_id from public.notifications where poll_id = pg_temp.id('poll') $$,
  $$ values ('Jantar da equipa: que dia?', pg_temp.at(3, '12:00'), pg_temp.at(3, '12:00'), pg_temp.id('team')) $$, 'with the question and when it closes');
select pg_temp.time_is(0, '23:30');
select pg_temp.act_as(1);
select pg_temp.keep('night', pg_temp.new_poll('Equipamento novo?', 1));
select is(pg_temp.goes_out('night', 'poll_created'), pg_temp.at(1, '09:00'), 'at night it waits for 09:00');

-- ---------- the reminder ----------
reset role;
select is(pg_temp.job(1, '09:00', 'night'), '', 'a poll open for one day has no reminder: it would come together with the news');
select is(pg_temp.job(1, '23:00', 'night'), '', 'not even later that day');
select is(pg_temp.job(2, '11:55', 'poll'), '', 'nothing before the 24 hours');
select is(pg_temp.job(2, '12:00', 'poll'), 'Ana Bruno Diogo Eva', 'at 24 hours, only who hasn''t voted, the author included');
select is(pg_temp.job(2, '12:05', 'poll'), 'Ana Bruno Diogo Eva', 'and only once');
select is((select count(*)::int from public.notifications where type = 'poll_reminder' and poll_id = pg_temp.id('poll')), 4, 'one each');
select is(pg_temp.goes_out('poll', 'poll_reminder'), pg_temp.at(2, '12:00'), 'right away');
select is((select max(q.expires_at) from private.notification_queue q join public.notifications n on n.id = q.notification_id where n.type = 'poll_reminder' and n.poll_id = pg_temp.id('poll')), pg_temp.at(3, '12:00'), 'not worth sending once the poll closes');
select pg_temp.time_is(5, '02:00');
select pg_temp.act_as(1);
select pg_temp.keep('owl', pg_temp.new_poll('Quem leva as bolas?', 2));
reset role;
select is(pg_temp.job(6, '02:00', 'owl'), '', 'a reminder due at night');
select is(pg_temp.job(6, '09:00', 'owl'), 'Ana Bruno Carla Diogo Eva', 'goes out at 09:00');

-- ---------- "Lembrar" ----------
select pg_temp.time_is(10, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('nudge', pg_temp.new_poll('Quem quer camisola?', 3));
select pg_temp.act_as(5);
select pg_temp.vote('nudge', 1);
select throws_ok($$ select public.remind_poll(pg_temp.id('nudge')) $$, '42501', 'not_staff', 'a member can''t remind');
select pg_temp.act_as(6);
select throws_ok($$ select public.remind_poll(pg_temp.id('nudge')) $$, '42501', 'not_staff', 'nor someone from outside');
select pg_temp.act_as(1);
select throws_ok($$ select public.remind_poll(gen_random_uuid()) $$, 'P0001', 'poll_not_found', 'a poll that doesn''t exist can''t be reminded');
select pg_temp.time_is(12, '10:30');
select results_eq($$ select * from public.remind_poll(pg_temp.id('nudge')) $$, $$ values (3, 3, pg_temp.at(12, '10:30')) $$, 'the admin reminds who hasn''t voted, and hears how many have no notifications on');
select is(pg_temp.told('nudge', 'poll_reminder_manual'), 'Bruno Carla Diogo', 'not herself, nor who has voted');
select throws_ok($$ select public.remind_poll(pg_temp.id('nudge')) $$, 'P0001', 'reminded_recently', 'once every 12 hours');
select is(pg_temp.job(12, '12:00', 'nudge'), 'Ana', 'the 24-hour reminder skips who was reminded in the last 2 hours');
select is(pg_temp.job(12, '12:30', 'nudge'), 'Ana Bruno Carla Diogo', 'and reaches them after that');
select pg_temp.act_as(2);
select pg_temp.time_is(12, '23:15');
select results_eq($$ select people, sends_at from public.remind_poll(pg_temp.id('nudge')) $$, $$ values (3, pg_temp.at(13, '09:00')) $$, 'at night it waits for 09:00');
select pg_temp.vote('nudge', 2);
select pg_temp.act_as(1);
select pg_temp.vote('nudge', 2);
select pg_temp.act_as(3);
select pg_temp.vote('nudge', 2);
select pg_temp.act_as(4);
select pg_temp.vote('nudge', 2);
select pg_temp.time_is(13, '11:30');
select pg_temp.act_as(1);
select throws_ok($$ select public.remind_poll(pg_temp.id('nudge')) $$, 'P0001', 'nobody_to_remind', 'with everyone''s vote in there is nobody to remind');
select pg_temp.time_is(14, '02:00');
select pg_temp.keep('early', pg_temp.new_poll('Fecha de madrugada?', 1));
select pg_temp.time_is(15, '01:00');
select throws_ok($$ select public.remind_poll(pg_temp.id('early')) $$, 'P0001', 'quiet_hours', 'no reminder at night for a poll that closes before the morning');

-- ---------- closing ----------
select pg_temp.time_is(15, '02:00');
select throws_ok($$ select public.remind_poll(pg_temp.id('early')) $$, 'P0001', 'poll_closed', 'nor after it closes');
select throws_ok($$ select pg_temp.vote('early', 1) $$, 'P0001', 'poll_closed', 'nobody votes once it''s closed');
select throws_ok($$ select pg_temp.vote('early', 1, 3600) $$, 'P0001', 'poll_closed', 'not even someone who tapped before and had no signal: a result people have seen can''t change');

-- ---------- sending ----------
reset role;
select pg_temp.clear();
select pg_temp.time_is(20, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('send', pg_temp.new_poll('Vens ao jantar?', 3));
select pg_temp.act_as(3);
select public.save_push_device('https://fcm.googleapis.com/fcm/send/carla', repeat('B', 87), repeat('a', 22));
select pg_temp.act_as(4);
select pg_temp.vote('send', 1);
reset role;
create temp table claimed as select x from jsonb_array_elements(pg_temp.claim()) x;
select results_eq($$ select p.display_name, x ->> 'type', (x ->> 'poll_id')::uuid, x ->> 'event_id', x ->> 'email' from claimed join public.notifications n on n.id = (x ->> 'id')::uuid join public.profiles p on p.id = n.user_id $$,
  $$ values ('Carla', 'poll_created', pg_temp.id('send'), null::text, null::text) $$, 'only who has notifications on gets it, with the poll it''s about');
select is(pg_temp.told('send', 'poll_created'), 'Bruno Carla Eva', 'the others have it in the bell, except who has voted already');
select is((select string_agg(distinct q.outcome, ' ') from private.notification_queue q join public.notifications n on n.id = q.notification_id where n.user_id in (pg_temp.uid(2), pg_temp.uid(5))), 'inbox', 'and never get an email');
select pg_temp.clear();
select is(pg_temp.job(22, '12:00', 'send'), 'Ana Bruno Carla Eva', 'a reminder is about to go out');
select pg_temp.act_as(3);
select pg_temp.vote('send', 2);
reset role;
select is(pg_temp.claim(), '[]'::jsonb, 'but not to who has just voted');
select is(pg_temp.told('send', 'poll_reminder'), 'Ana Bruno Eva', 'and it goes from their bell too');

-- ---------- the bell ----------
select pg_temp.act_as(5);
select public.read_poll_notifications(pg_temp.id('poll'));
select is((select count(*)::int from public.notifications where read_at is null), 1, 'opening one poll leaves the alerts about another');
select public.read_poll_notifications(pg_temp.id('send'));
select is((select count(*)::int from public.notifications where read_at is null), 0, 'and marks its own as read');
reset role;
select is((select count(*)::int from public.notifications where read_at is null), 2, 'only mine');

-- ---------- leaving, and limits ----------
select pg_temp.act_as(3);
select public.leave_team(pg_temp.id('team'));
reset role;
select is((select count(*)::int from public.poll_votes where poll_id = pg_temp.id('send') and user_id = pg_temp.uid(3)), 0, 'someone who leaves no longer counts in an open poll');
select is((select count(*)::int from public.poll_votes where poll_id = pg_temp.id('nudge') and user_id = pg_temp.uid(3)), 1, 'but a closed one keeps its result');
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.vote('send', 1) $$, 'P0001', 'poll_not_found', 'and can''t vote any more');
select pg_temp.act_as(1);
select pg_temp.new_poll('Mais uma?', 2) from generate_series(1, 18);
select throws_ok($$ select pg_temp.new_poll('Mais uma?', 2) $$, 'P0001', 'too_many_polls', '20 open polls are enough');
reset role;
delete from public.teams where id = pg_temp.id('team');
select is((select count(*)::int from public.polls) + (select count(*)::int from public.notifications where poll_id is not null), 1, 'deleting a team deletes its polls and the alerts about them');

select * from finish();
rollback;
