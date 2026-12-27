-- Billing: which days a team has, what a paused team can't do, paying, extra places, refunds, alerts and splitting the cost
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(186);

-- On this computer there may be teams, alerts, devices and a sender already. These tests start without any, and switched off.
delete from public.teams;
delete from public.notifications;
delete from private.plan_payments;
delete from private.trials;
delete from private.push_subscriptions;
delete from vault.secrets where name = 'notifications_url';
update private.billing set launch_at = null, online_payments = true;

-- Ana is admin, Bruno is captain, Carla and Diogo are members. The others come and go.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@test.local' from generate_series(1, 40) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    coalesce((array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo'])[n], 'Jogador ' || n), 'mid'
  from generate_series(1, 40) n;

create function pg_temp.uid(n int) returns uuid language sql as
  $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.act_as_server() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
-- Fixed winter days, when Portugal and UTC have the same time: day 0 is 1 February 2037. So far ahead because
-- answering a game goes by the real clock, and these games have to be still to come.
create function pg_temp.d(day int) returns date language sql immutable as $$ select date '2037-02-01' + day $$;
create function pg_temp.at(day int, clock time) returns timestamptz language sql stable as $$ select (pg_temp.d(day) + clock) at time zone 'Europe/Lisbon' $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(day int, clock time default '12:00') returns void language sql as $$ select set_config('test.now', pg_temp.at(day, clock)::text, true) $$;
create function pg_temp.launch(at timestamptz) returns void language sql security definer as $$ update private.billing set launch_at = at $$;

create function pg_temp.new_team(name text, n int) returns uuid language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  return pg_temp.keep(name, public.create_team('Equipa ' || name, 'Lisboa'));
end $$;
create function pg_temp.join(team text, n int) returns uuid language plpgsql security definer as $$
begin
  insert into public.team_members (team_id, user_id) values (pg_temp.id(team), pg_temp.uid(n));
  return pg_temp.id(team);
end $$;
/* At 20:00 on that day. Written straight into the table, with billing switched off for a moment so that a pause isn't in the way. */
create function pg_temp.new_game(name text, team text, day int) returns uuid language plpgsql security definer as $$
declare
  v uuid;
  v_launch timestamptz := (select launch_at from private.billing);
begin
  update private.billing set launch_at = null;
  insert into public.venues (team_id, name, address) values (pg_temp.id(team), 'Campo ' || name, '') returning id into v;
  insert into public.events (team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, created_by, created_at)
    values (pg_temp.id(team), 'game', pg_temp.at(day, '20:00'), pg_temp.at(day, '21:00'), v, 4, 5000, 24, pg_temp.at(day - 1, '20:00'),
      (select admin_id from public.teams where id = pg_temp.id(team)), pg_temp.at(day - 10, '12:00')) returning id into v;
  update private.billing set launch_at = v_launch;
  return pg_temp.keep(name, v);
end $$;
/* The admin pays, and Stripe's message arrives. */
create function pg_temp.start(name text, team text, n int, months int, packs int default 0) returns int language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.act_as(n);
  v := public.start_plan_payment(pg_temp.id(team), months, packs, true);
  perform pg_temp.keep(name, (v ->> 'id')::uuid);
  perform set_config('test.' || name || '_cents', v ->> 'cents', true);
  return (v ->> 'cents')::int;
end $$;
create function pg_temp.confirm(name text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.act_as_server();
  v := public.confirm_plan_payment(pg_temp.id(name), 'cs_' || name, 'pi_' || name, current_setting('test.' || name || '_cents')::int, 'eur', current_setting('test.now')::timestamptz);
  -- A minute later, so that two payments are never at the same moment.
  perform set_config('test.now', (current_setting('test.now')::timestamptz + interval '1 minute')::text, true);
  return v;
end $$;
create function pg_temp.pay(name text, team text, n int, months int, packs int default 0) returns text language plpgsql as $$
begin
  perform pg_temp.start(name, team, n, months, packs);
  return pg_temp.confirm(name);
end $$;
create function pg_temp.refund(name text, cents int) returns text language plpgsql as $$
begin
  perform pg_temp.act_as_server();
  return public.refund_plan_payment('pi_' || name, cents, current_setting('test.now')::timestamptz);
end $$;
create function pg_temp.last_day(team text) returns date language sql security definer as $$ select last_day from private.plan_of(pg_temp.id(team)) $$;
create function pg_temp.paused(team text) returns boolean language sql security definer as $$ select paused from private.plan_of(pg_temp.id(team)) $$;
create function pg_temp.packs(team text) returns int language sql security definer as $$ select packs from private.plan_of(pg_temp.id(team)) $$;
/* As that person sees it. */
create function pg_temp.plan(team text, n int) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  return public.team_plan(pg_temp.id(team));
end $$;
/* Runs the job at that moment, then says which plan alerts exist: "Ana plan_ending 7". */
create function pg_temp.alerts() returns text language plpgsql security definer as $$
begin
  perform private.queue_plan_reminders();
  return (select coalesce(string_agg(p.display_name || ' ' || n.type || ' ' || (n.payload ->> 'days'), ', ' order by n.created_at, p.display_name), '')
    from public.notifications n join public.profiles p on p.id = n.user_id where n.type like 'plan_%');
end $$;
/* What the sender gets now. Only the owner of the tables sees the key. */
create function pg_temp.sent() returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(i order by i ->> 'type'), '[]') from jsonb_array_elements(private.claim_notifications(private.secret('notifications_key')) -> 'items') i $$;
create function pg_temp.forget_alerts() returns void language sql security definer as $$ delete from public.notifications $$;

-- ---------- who can touch what ----------
select is_empty(
  $$ select grantee || ' ' || table_name from information_schema.role_table_grants where table_schema = 'private'
     and table_name in ('billing', 'team_billing', 'trials', 'plan_payments') and grantee in ('anon', 'authenticated', 'service_role') $$,
  'nobody reaches the billing tables directly');
select function_privs_are('public', f, a::text[], 'authenticated', array[]::text[], f || ' is closed to people')
  from (values ('confirm_plan_payment', '{uuid,text,text,integer,text,timestamptz}'), ('refund_plan_payment', '{text,integer,timestamptz}'), ('save_plan_session', '{uuid,text,text}')) x (f, a);
select function_privs_are('private', f, a::text[], 'authenticated', array[]::text[], 'private.' || f || ' too')
  from (values ('confirm_plan_payment', '{uuid,text,text,integer,text,timestamptz}'), ('refund_plan_payment', '{text,integer,timestamptz}'), ('save_plan_session', '{uuid,text,text}'), ('plan_of', '{uuid}'), ('plan_periods', '{uuid}')) x (f, a);
select function_privs_are('public', f, a::text[], 'anon', array[]::text[], f || ' is closed to logged-out visitors')
  from (values ('confirm_plan_payment', '{uuid,text,text,integer,text,timestamptz}'), ('team_plan', '{uuid}'), ('new_team_plan', '{}'),
    ('start_plan_payment', '{uuid,integer,integer,boolean}'), ('record_plan_expense', '{uuid,uuid[]}'), ('read_plan_notifications', '{uuid}')) x (f, a);

-- ---------- switched off ----------
select pg_temp.time_is(-40);
select pg_temp.new_team('t', 1);
select pg_temp.join('t', 2), pg_temp.join('t', 3), pg_temp.join('t', 4);
select public.set_captain(pg_temp.id('t'), pg_temp.uid(2));
select pg_temp.time_is(0);
select is(pg_temp.plan('t', 1) - array['team', 'last_day'], '{"is_admin": true, "on": false, "free": false, "launch_day": null, "on_trial": true, "packs": 0, "places": 15, "members": 4, "pack_months": null, "packs_ahead": 0, "payments": [], "online": true, "request": null}'::jsonb,
  'switched off, a team whose 15 days are long gone has nothing to pay');
select is(public.new_team_plan(), 'off', 'and a new team neither');
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, true) $$, 'P0001', 'plan_off', 'nothing can be paid');
select lives_ok($$ select public.create_poll(pg_temp.id('t'), 'Levamos bolas?', array['Sim', 'Não'], 3) $$, 'polls work');
select lives_ok($$ select public.create_event(pg_temp.id('t'), 'game', (now() at time zone 'Europe/Lisbon')::date + 3, '20:00', 60, 'Campo', '', 4, 0, 24, true) $$, 'games work');
select is(pg_temp.alerts(), '', 'and the admin hears nothing');

select pg_temp.launch(pg_temp.at(10, '00:00'));
select is(pg_temp.plan('t', 1) ->> 'launch_day', pg_temp.d(10)::text, 'with a launch day ahead, the app can announce it');
select is(pg_temp.plan('t', 1) ->> 'on', 'false', 'and nothing else changes yet');
select is(public.new_team_plan(), 'off', 'not even for new teams');

-- ---------- trials ----------
select pg_temp.new_team('early', 5);
select public.leave_team(pg_temp.id('early'));
select pg_temp.time_is(10, '00:00');
select is(pg_temp.last_day('t'), pg_temp.d(25), 'on launch day, a team that already existed starts 15 new days');
select is(public.new_team_plan(), 'trial', 'whoever closed their team before the launch still has their trial');
select pg_temp.act_as(1);
select is(public.new_team_plan(), 'no_trial', 'the admin of a team from before has used theirs');
select pg_temp.time_is(11);
select pg_temp.new_team('eva', 5);
select is(pg_temp.last_day('eva'), pg_temp.d(26), 'a team made after the launch has 15 days from that day');
select is(pg_temp.plan('eva', 5) ->> 'on_trial', 'true', 'and knows it''s a trial');
select pg_temp.new_team('eva2', 5);
select is(pg_temp.last_day('eva2'), null, 'the second team of the same person has no days');
select ok(pg_temp.paused('eva2'), 'so it''s paused from the start');
select throws_ok($$ select public.create_event(pg_temp.id('eva2'), 'game', (now() at time zone 'Europe/Lisbon')::date + 3, '20:00', 60, 'Campo', '', 4, 0, 24, false) $$, 'P0001', 'team_paused', 'and can''t book games before paying');
select public.leave_team(pg_temp.id('eva2'));
select public.leave_team(pg_temp.id('eva'));
select is(public.new_team_plan(), 'no_trial', 'closing the team after the launch doesn''t give the trial back');

-- ---------- 3 more days, then the pause ----------
select pg_temp.new_game('soon', 't', 28), pg_temp.new_game('later', 't', 30), pg_temp.new_game('off', 't', 31), pg_temp.new_game('found', 't', 32);
select pg_temp.act_as(1);
select public.set_event_cancelled(pg_temp.id('off'), true);
select pg_temp.time_is(27, '10:00');
select pg_temp.keep('poll', public.create_poll(pg_temp.id('t'), 'Jantar?', array['Sim', 'Não'], 5));
select pg_temp.time_is(28, '23:59');
select ok(not pg_temp.paused('t'), 'the third day after the end is still a normal one, until midnight');
select pg_temp.time_is(29, '00:00');
select ok(pg_temp.paused('t'), 'and then it''s paused');
select throws_ok($$ select public.create_event(pg_temp.id('t'), 'game', (now() at time zone 'Europe/Lisbon')::date + 3, '20:00', 60, 'Campo', '', 4, 0, 24, false) $$, 'P0001', 'team_paused', 'no new games');
select throws_ok($$ select public.create_event(pg_temp.id('t'), 'game', (now() at time zone 'Europe/Lisbon')::date + 3, '20:00', 60, 'Campo', '', 4, 0, 24, true) $$, 'P0001', 'team_paused', 'nor weekly ones');
select throws_ok($$ select public.create_poll(pg_temp.id('t'), 'Outra?', array['Sim', 'Não'], 3) $$, 'P0001', 'team_paused', 'no new polls');
select throws_ok($$ select public.set_event_cancelled(pg_temp.id('off'), false) $$, 'P0001', 'team_paused', 'a cancelled game can''t come back');
select throws_ok($$ select public.remind_event(pg_temp.id('later')) $$, 'P0001', 'team_paused', 'nobody is reminded of a paused game');
select throws_ok($$ select public.set_rsvp(pg_temp.id('later'), 'going') $$, 'P0001', 'team_paused', 'no answers on a game after the last day');
select throws_ok($$ select public.add_guest(pg_temp.id('later'), 'Zé') $$, 'P0001', 'team_paused', 'nor guests');
select lives_ok($$ select public.set_rsvp(pg_temp.id('soon'), 'going') $$, 'an answer to a game from before still arrives');
select lives_ok($$ select public.vote_poll(pg_temp.id('poll'), (select id from public.poll_options where poll_id = pg_temp.id('poll') limit 1)) $$, 'open polls still take votes');
select throws_ok($$ select public.create_poll(pg_temp.id('t'), 'Outra?', array['Sim', 'Não'], 3) $$, 'P0001', 'team_paused', 'but there are no new ones');
select is((select count(*)::int from public.events where team_id = pg_temp.id('t') and starts_at > pg_temp.at(20, '00:00')), 4, 'everyone still sees the games');
select lives_ok($$ select public.record_expense(pg_temp.id('soon'), pg_temp.uid(1), 5000, jsonb_build_array(jsonb_build_object('user_id', pg_temp.uid(1), 'plays', true), jsonb_build_object('user_id', pg_temp.uid(3), 'plays', true))) $$,
  'what was paid for a game from before can still be written down');
select pg_temp.act_as(3);
select lives_ok($$ select public.claim_share((select id from public.expenses where event_id = pg_temp.id('soon')), true) $$, 'and settled');
select pg_temp.act_as(1);
select pg_temp.time_is(30, '22:00');
select throws_ok($$ select public.record_expense(pg_temp.id('later'), pg_temp.uid(1), 5000, jsonb_build_array(jsonb_build_object('user_id', pg_temp.uid(1), 'plays', true), jsonb_build_object('user_id', pg_temp.uid(3), 'plays', true))) $$,
  'P0001', 'team_paused', 'but not for one played while paused');
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('found'), true) $$, 'a game can still be cancelled, so nobody turns up');

-- A player found before the pause: they can't say yes now, but whoever had said yes can still drop out.
set local role postgres;
select pg_temp.new_game('invited', 't', 33), pg_temp.new_game('sided', 't', 34);
select pg_temp.launch(null);
insert into public.rsvps (event_id, team_id, user_id, status, answered_at) select pg_temp.id('sided'), pg_temp.id('t'), pg_temp.uid(n), 'going', now() from unnest(array[1, 3]) n;
insert into public.player_invites (event_id, team_id, user_id, name, status, invited_by, created_at)
  select e.id, e.team_id, pg_temp.uid(n), 'Jogador ' || n, s, pg_temp.uid(1), private.clock() from public.events e, (values (20, 'pending'), (21, 'accepted'), (22, 'pending')) x (n, s) where e.id = pg_temp.id('invited');
insert into public.event_guests (event_id, team_id, user_id, name, added_by) values (pg_temp.id('invited'), pg_temp.id('t'), pg_temp.uid(21), 'Jogador 21', pg_temp.uid(1));
select pg_temp.launch(pg_temp.at(10, '00:00'));
select throws_ok($$ insert into public.player_invites (event_id, team_id, user_id, name, invited_by, created_at) values (pg_temp.id('invited'), pg_temp.id('t'), pg_temp.uid(23), 'X', pg_temp.uid(1), now()) $$, 'P0001', 'team_paused', 'no new invites');
select pg_temp.act_as(1);
select throws_ok($$ select public.set_sides(pg_temp.id('sided'), array[pg_temp.uid(1)], array[pg_temp.uid(3)]) $$, 'P0001', 'team_paused', 'no sides either');
select pg_temp.act_as(20);
select throws_ok($$ select public.answer_player_invite(pg_temp.id('invited'), true) $$, 'P0001', 'team_paused', 'an invited player can''t say yes');
select is(public.answer_player_invite(pg_temp.id('invited'), false), 'declined', 'but can say no');
select pg_temp.act_as(21);
select is(public.answer_player_invite(pg_temp.id('invited'), false), 'left', 'and whoever had said yes can drop out');
set local role postgres;
select pg_temp.launch(null);
insert into public.event_guests (event_id, team_id, user_id, name, added_by) values (pg_temp.id('invited'), pg_temp.id('t'), pg_temp.uid(22), 'Jogador 22', pg_temp.uid(1));
select pg_temp.launch(pg_temp.at(10, '00:00'));
select lives_ok($$ select pg_temp.join('t', 22) $$, 'a found player can join a paused team');
select is((select status from public.rsvps where event_id = pg_temp.id('invited') and user_id = pg_temp.uid(22)), 'going', 'and their yes moves with them');
delete from public.team_members where user_id = pg_temp.uid(22);

-- ---------- alerts of a paused game ----------
select pg_temp.forget_alerts();
select pg_temp.time_is(31, '20:30');
select private.queue_reminders();
select is_empty($$ select type from public.notifications where event_id = pg_temp.id('invited') $$, 'a paused game asks nobody to answer');
select private.notify(array[pg_temp.uid(3)], 'event_created', e, private.clock(), e.starts_at) from public.events e where id = pg_temp.id('invited');
select private.notify(array[pg_temp.uid(4)], 'event_changed', e, private.clock(), e.starts_at, jsonb_build_object('was_starts_at', e.starts_at)) from public.events e where id = pg_temp.id('invited');
insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) select pg_temp.uid(n), 'https://push.test/' || n, repeat('B', 87), repeat('A', 22) from generate_series(1, 4) n;
select is((select string_agg(i ->> 'type', ' ') from jsonb_array_elements(pg_temp.sent()) i), 'event_changed', 'one still waiting isn''t sent, unless it says the game changed');
select pg_temp.forget_alerts();

-- ---------- paying ----------
select pg_temp.time_is(31, '12:00');
select is(private.plan_cents(m, p, x), c, format('%s months and %s packs (%s) cost %s cents', m, p, x, c))
  from (values (1, 0, 0, 1000), (3, 0, 0, 3000), (6, 0, 0, 6000), (12, 0, 0, 12000), (1, 1, 0, 1300), (6, 3, 0, 11400), (0, 1, 1, 300), (0, 2, 4, 2400)) v (m, p, x, c);
select pg_temp.act_as(2);
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, true) $$, '42501', 'not_admin', 'the captain doesn''t pay');
select pg_temp.act_as(6);
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, true) $$, '42501', 'not_admin', 'nor an outsider');
select throws_ok($$ select public.team_plan(pg_temp.id('t')) $$, 'P0001', 'not_member', 'who can''t even see it');
select pg_temp.act_as(1);
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, false) $$, 'P0001', 'no_consent', 'they have to ask for it to start right away');
select throws_ok(format($$ select public.start_plan_payment(pg_temp.id('t'), %s, %s, true) $$, m, p), '23514', 'bad_plan', format('%s months and %s packs aren''t for sale', m, p))
  from (values ('0', '0'), ('13', '0'), ('-1', '0'), ('1', '4'), ('null', '0'), ('1', 'null'), ('0', '1')) v (m, p);
select is(pg_temp.start('p1', 't', 1, 1), 1000, 'one month is €10');
select is(pg_temp.start('p1b', 't', 1, 1), 1000, 'asking again');
select is(pg_temp.id('p1b'), pg_temp.id('p1'), 'leads to the same payment');
select pg_temp.start('p1c', 't', 1, 3);
select isnt(pg_temp.id('p1c'), pg_temp.id('p1'), 'another number of months is another payment');
select ok(pg_temp.paused('t'), 'starting to pay changes nothing');
select pg_temp.act_as_server();
select throws_ok($$ select public.confirm_plan_payment(pg_temp.id('p1'), 'cs_p1', 'pi_p1', 100, 'eur', now()) $$, 'P0001', 'wrong_amount', 'another amount isn''t accepted');
select throws_ok($$ select public.confirm_plan_payment(pg_temp.id('p1'), 'cs_p1', 'pi_p1', 1000, 'usd', now()) $$, 'P0001', 'wrong_amount', 'nor another currency');
select throws_ok($$ select public.confirm_plan_payment(gen_random_uuid(), 'cs_x', 'pi_x', 1000, 'eur', now()) $$, 'P0001', 'payment_not_found', 'nor a payment that isn''t ours');
select is(pg_temp.confirm('p1'), 'paid', 'Stripe says it''s paid');
select is(pg_temp.confirm('p1'), 'already', 'and saying it again does nothing');
select throws_ok($$ select public.confirm_plan_payment(pg_temp.id('p1'), 'cs_p1', 'pi_other', 1000, 'eur', now()) $$, 'P0001', 'paid_twice', 'the same one paid twice doesn''t go unnoticed');
select ok(not pg_temp.paused('t'), 'the team is back');
select is(pg_temp.last_day('t'), date '2037-04-03', 'paused, a month starts on the day it''s paid: 4 March to 3 April');
select pg_temp.act_as(3);
select lives_ok($$ select public.set_rsvp(pg_temp.id('invited'), 'going') $$, 'and its games take answers again');
select is(pg_temp.plan('t', 3) -> 'payments', 'null'::jsonb, 'a member doesn''t see the payments');
select is(pg_temp.plan('t', 3) ->> 'last_day', '2037-04-03', 'but sees until when');
select pg_temp.act_as(1);
select is((pg_temp.plan('t', 1) -> 'payments' -> 0) - array['id', 'paid_at'], '{"months": 1, "packs": 0, "cents": 1000, "from_day": "2037-03-04", "to_day": "2037-04-03", "refunded_cents": null, "payer": "Ana", "is_mine": true, "expense_id": null, "by_hand": false}'::jsonb, 'the admin does');

-- Paying early, and in the 3 extra days.
select pg_temp.time_is(40);
select pg_temp.pay('p2', 't', 1, 3);
select is(pg_temp.last_day('t'), date '2037-07-03', 'paying early adds to the end');
select pg_temp.time_is(155);
select is(pg_temp.last_day('t') + 3, (current_setting('test.now')::timestamptz at time zone 'Europe/Lisbon')::date, '(3 days after it ended)');
select pg_temp.pay('p3', 't', 1, 1);
select is(pg_temp.last_day('t'), date '2037-08-03', 'paying in the 3 extra days counts from the end, not from that day');
select pg_temp.pay('p4', 't', 1, 12);
select pg_temp.act_as(1);
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, true) $$, 'P0001', 'paid_far_ahead', 'paying for more than a year ahead is probably a mistake');

-- Month ends.
select pg_temp.new_team('ends', 5);
select ok(pg_temp.paused('ends'), '(a team with no trial)');
select set_config('test.now', '2037-08-31 12:00+01', true);
select pg_temp.pay('e1', 'ends', 5, 1);
select is(pg_temp.last_day('ends'), date '2037-09-30', 'a month from 31 August goes to 30 September');
select pg_temp.pay('e2', 'ends', 5, 1);
select is(pg_temp.last_day('ends'), date '2037-10-31', 'and the next is all of October');

-- Paying during the trial.
select pg_temp.time_is(300);
select pg_temp.new_team('trial', 7);
select is(pg_temp.last_day('trial'), pg_temp.d(315), '(15 days)');
select pg_temp.pay('tr1', 'trial', 7, 1);
select is(pg_temp.last_day('trial'), (pg_temp.d(315) + interval '1 month')::date, 'paying during the trial adds after its last day');
select is(pg_temp.plan('trial', 7) ->> 'on_trial', 'false', 'and it isn''t a trial any more');

-- Weekly games go by the real clock, so these teams live today.
select set_config('test.now', now()::text, true);
select pg_temp.launch(now() - interval '100 days');
select pg_temp.new_team('weekly', 8);
select public.create_event(pg_temp.id('weekly'), 'game', (now() at time zone 'Europe/Lisbon')::date + 1, '20:00', 60, 'Campo', '', 4, 0, 24, true);
set local role postgres;
select is((select count(*)::int from public.events where team_id = pg_temp.id('weekly')), 4, '(4 weeks of games)');
delete from public.events where team_id = pg_temp.id('weekly') and series_date > (now() at time zone 'Europe/Lisbon')::date + 1;
update public.teams set trial_ends_at = now() - interval '10 days' where id = pg_temp.id('weekly');
select is(private.create_series_events(null, private.lisbon_today()), 0, 'the nightly job skips a paused team, without failing');
select is(pg_temp.pay('w1', 'weekly', 8, 1), 'paid', 'and when it pays');
set local role postgres;
select is((select count(*)::int from public.events where team_id = pg_temp.id('weekly')), 4, 'the missing weekly games are there at once');

-- What still works in a paused team that has a weekly game.
select pg_temp.new_team('stopped', 39);
select public.create_event(pg_temp.id('stopped'), 'game', (now() at time zone 'Europe/Lisbon')::date + 1, '20:00', 60, 'Campo', '', 4, 0, 24, true);
set local role postgres;
update public.teams set trial_ends_at = now() - interval '10 days' where id = pg_temp.id('stopped');
select is((private.plan_of(pg_temp.id('stopped'))).paused, true, '(paused)');
update public.events set created_by = pg_temp.uid(38) where team_id = pg_temp.id('stopped');
select lives_ok($$ delete from auth.users where id = pg_temp.uid(38) $$, 'someone who booked its games can still delete their account');
select is((select count(*)::int from public.events where team_id = pg_temp.id('stopped') and created_by is null), 4, 'and the games stay');
select pg_temp.act_as(39);
select lives_ok($$ select public.stop_series((select id from public.events where team_id = pg_temp.id('stopped') order by starts_at limit 1)) $$, 'a weekly game can be stopped');
set local role postgres;
select is((select count(*)::int from public.events where team_id = pg_temp.id('stopped')), 1, 'and the ones after it are gone');

-- ---------- extra places ----------
select pg_temp.launch(pg_temp.at(10, '00:00'));
select pg_temp.time_is(400);
select pg_temp.new_team('big', 9);
select pg_temp.join('big', n) from generate_series(10, 23) n;
select throws_ok($$ select pg_temp.join('big', 24) $$, 'P0001', 'team_full', '15 is the limit');
select pg_temp.act_as(9);
select throws_ok($$ select public.start_plan_payment(pg_temp.id('big'), 0, 1, true) $$, '23514', 'bad_plan', 'on a trial, places come with the months');
select is(pg_temp.start('b1', 'big', 9, 2, 1), 2600, 'two months with 5 more places are €26');
select pg_temp.confirm('b1');
select lives_ok($$ select pg_temp.join('big', 24) $$, 'and the places are there at once, still on the trial');
select is(pg_temp.plan('big', 9) ->> 'places', '20', 'the app shows 20');
select is((select max_members::int from public.invite_preview((select code from public.team_invites where team_id = pg_temp.id('big')))), 20, 'and so does the invite');
select is(pg_temp.last_day('big'), (pg_temp.d(415) + interval '2 months')::date, '(trial, and then two months)');
select is(pg_temp.plan('big', 9) ->> 'pack_months', '2', 'another pack would cost two months, not the trial''s days');
select is(pg_temp.start('b2', 'big', 9, 0, 1), 600, 'so €6');
select pg_temp.confirm('b2');
select is(pg_temp.packs('big'), 2, 'two packs');
select pg_temp.act_as(9);
select throws_ok($$ select public.start_plan_payment(pg_temp.id('big'), 0, 2, true) $$, 'P0001', 'too_many_packs', 'three are the most');
select is(pg_temp.last_day('big'), (pg_temp.d(415) + interval '2 months')::date, 'buying places doesn''t add days');
select set_config('test.now', ((pg_temp.d(415) + interval '1 month' + interval '1 day' + time '12:00') at time zone 'Europe/Lisbon')::text, true);
select is(pg_temp.plan('big', 9) ->> 'pack_months', '1', 'in the last month a pack costs one');
select set_config('test.now', ((pg_temp.last_day('big') + 3 + time '12:00') at time zone 'Europe/Lisbon')::text, true);
select is(pg_temp.packs('big'), 2, 'the places last through the 3 extra days');
select is(pg_temp.plan('big', 9) -> 'pack_months', 'null'::jsonb, 'when buying only places isn''t possible');
select pg_temp.pay('b3', 'big', 9, 1, 0);
select is(pg_temp.packs('big'), 0, 'paid again without packs, they''re gone');
select is((select count(*)::int from public.team_members where team_id = pg_temp.id('big')), 16, 'nobody is taken out');
select pg_temp.act_as(9);
select public.remove_member(pg_temp.id('big'), pg_temp.uid(24));
select throws_ok($$ select pg_temp.join('big', 25) $$, 'P0001', 'team_full', 'but nobody else can join');
select is(pg_temp.pay('b4', 'big', 9, 1, 2), 'paid', 'the next month, with two packs');
select is(pg_temp.packs('big'), 0, 'they start with that month, because this one was paid without');

-- ---------- refunds ----------
select pg_temp.time_is(600);
select pg_temp.new_team('back', 26);
select set_config('role', 'postgres', true);
update public.teams set trial_ends_at = null where id = pg_temp.id('back');
select pg_temp.pay('r1', 'back', 26, 1);
select pg_temp.pay('r2', 'back', 26, 1);
select pg_temp.time_is(608);
select throws_ok($$ select pg_temp.refund('nothing', 100) $$, 'P0001', 'payment_not_found', 'a refund of something else is refused');
select is(pg_temp.refund('r1', 700), 'refunded', 'the owner gives back part of a month');
select is(pg_temp.last_day('back'), (pg_temp.d(608) + 1 + interval '1 month')::date - 1, 'it ends that day, and the next payment starts the day after');
select is(pg_temp.refund('r1', 1000), 'refunded', 'and then the rest');
select is(pg_temp.plan('back', 26) -> 'payments' -> 1 ->> 'refunded_cents', '1000', 'the total given back is kept');
select pg_temp.time_is(620);
select pg_temp.refund('r1', 1000);
select is((pg_temp.plan('back', 26) -> 'payments' -> 1 ->> 'to_day')::date, pg_temp.d(608), 'and the day is the first refund''s');
select pg_temp.refund('r2', 1000);
select is(pg_temp.last_day('back'), pg_temp.d(620), 'giving back the other one too ends the plan that day');
select pg_temp.time_is(624);
select ok(pg_temp.paused('back'), 'and after 3 more days the team is paused');
select pg_temp.new_team('undo', 27);
select pg_temp.pay('u1', 'undo', 27, 6, 1);
select pg_temp.refund('u1', 7800);
select is(pg_temp.last_day('undo'), pg_temp.d(639), 'given back during the trial, the team still has its trial');
select is(pg_temp.packs('undo'), 0, 'without the extra places');
select is(pg_temp.plan('undo', 27) ->> 'on_trial', 'true', 'as if it had never been paid');

-- ---------- free teams, and trying it out before the launch ----------
select set_config('role', 'postgres', true);
insert into private.team_billing (team_id, free) values (pg_temp.id('t'), true);
select pg_temp.time_is(3000);
select ok(not pg_temp.paused('t'), 'a free team is never paused');
select is(pg_temp.plan('t', 1) ->> 'free', 'true', 'the app knows');
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, true) $$, 'P0001', 'plan_off', 'and there''s nothing to pay');
select pg_temp.launch(null);
select ok(not pg_temp.paused('back'), 'switched off again, nobody is paused');
select set_config('role', 'postgres', true);
insert into private.team_billing (team_id, testing) values (pg_temp.id('back'), true);
select ok(pg_temp.paused('back'), 'except a team that''s trying it out');
select is(pg_temp.pay('try', 'back', 26, 1), 'paid', 'which can pay');
select ok(not pg_temp.paused('back'), 'and is back');

-- ---------- telling the admin ----------
select set_config('role', 'postgres', true);
delete from public.teams;
delete from private.push_subscriptions;
select pg_temp.forget_alerts();
select pg_temp.launch(pg_temp.at(0, '00:00'));
select pg_temp.time_is(1);
select pg_temp.new_team('a', 28);
select pg_temp.join('a', 29);
select pg_temp.time_is(12, '12:00');
select is(pg_temp.alerts(), '', 'nothing 4 days before the trial ends');
select pg_temp.time_is(13, '08:59');
select is(pg_temp.alerts(), '', 'nor before 9 in the morning');
select pg_temp.time_is(13, '09:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_trial_ending 3', '3 days before, the admin is told');
select pg_temp.time_is(13, '09:05');
select is(pg_temp.alerts(), 'Jogador 28 plan_trial_ending 3', 'once, however many times the job runs');
select set_config('role', 'postgres', true);
insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) values (pg_temp.uid(28), 'https://push.test/28', repeat('B', 87), repeat('A', 22));
update public.profiles set email_alerts = false where id = pg_temp.uid(28);
select is((select jsonb_build_object('type', i -> 'type', 'devices', jsonb_array_length(i -> 'devices'), 'email', i -> 'email') from jsonb_array_elements(pg_temp.sent()) i),
  '{"type": "plan_trial_ending", "devices": 1, "email": "m28@test.local"}'::jsonb, 'by notification and by email, whatever they chose for the rest');
select pg_temp.time_is(14, '12:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_trial_ending 3', 'nothing more until it ends');
select pg_temp.time_is(16, '12:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_trial_ending 3', 'nor in the 3 extra days');
select pg_temp.time_is(20, '12:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_trial_ending 3, Jogador 28 plan_paused -4', 'on the first day of the pause, one more');
select pg_temp.pay('a1', 'a', 28, 1);
select is(pg_temp.sent(), '[]'::jsonb, 'paid before it went out, it isn''t sent');
select pg_temp.forget_alerts();
select pg_temp.time_is(40, '12:00');
select is(pg_temp.last_day('a'), date '2037-03-20', '(paid until 20 March)');
select pg_temp.time_is(40, '12:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_ending 7', 'what was paid ends in a week');
select pg_temp.time_is(41, '12:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_ending 7', 'and that''s all for now');
select pg_temp.time_is(46, '12:00');
select is(pg_temp.alerts(), 'Jogador 28 plan_ending 7, Jogador 28 plan_ending 1', 'and tomorrow');
select set_config('role', 'postgres', true);
select pg_temp.act_as(28);
select public.transfer_admin(pg_temp.id('a'), pg_temp.uid(29));
select is(pg_temp.sent(), '[]'::jsonb, 'whoever isn''t admin any more isn''t told');
select ok(pg_temp.alerts() like '%Jogador 29 plan_ending 1%', 'the new one is, on the same day');
select pg_temp.act_as(29);
select public.read_plan_notifications(pg_temp.id('a'));
select is((select count(*)::int from public.notifications where read_at is null), 0, 'and marks it as read');

-- ---------- splitting the cost ----------
select pg_temp.forget_alerts();
select pg_temp.time_is(46, '12:00');
select pg_temp.join('a', 30);
select pg_temp.start('s1', 'a', 29, 1);
select throws_ok($$ select public.record_plan_expense(pg_temp.id('s1'), array[pg_temp.uid(28), pg_temp.uid(29)]) $$, 'P0001', 'payment_not_found', 'only what''s paid can be split');
select pg_temp.confirm('s1');
select pg_temp.act_as(28);
select throws_ok($$ select public.record_plan_expense(pg_temp.id('s1'), array[pg_temp.uid(28), pg_temp.uid(29)]) $$, 'P0001', 'payment_not_found', 'and only by whoever paid');
select pg_temp.act_as(29);
select throws_ok($$ select public.record_plan_expense(pg_temp.id('s1'), array[pg_temp.uid(29)]) $$, 'P0001', 'nobody_to_split', 'with someone else');
select throws_ok($$ select public.record_plan_expense(pg_temp.id('s1'), array[pg_temp.uid(29), pg_temp.uid(31)]) $$, 'P0001', 'not_member', 'from the team');
select pg_temp.keep('x1', public.record_plan_expense(pg_temp.id('s1'), array[pg_temp.uid(28), pg_temp.uid(29), pg_temp.uid(30), pg_temp.uid(30)]));
select results_eq($$ select string_agg(amount_cents::text, ' ' order by amount_cents), sum(amount_cents)::int from public.expense_shares where expense_id = pg_temp.id('x1') $$, $$ values ('333 333 334', 1000) $$, '€10 by three, to the cent');
select results_eq($$ select name, status from public.expense_shares where expense_id = pg_temp.id('x1') order by name $$, $$ values ('Jogador 28', 'owed'), ('Jogador 29', 'confirmed'), ('Jogador 30', 'owed') $$, 'whoever paid owes nothing');
select throws_ok($$ select public.record_plan_expense(pg_temp.id('s1'), array[pg_temp.uid(28)]) $$, 'P0001', 'already_recorded', 'once');
select is(pg_temp.plan('a', 29) -> 'payments' -> 0 ->> 'expense_id', current_setting('test.x1'), 'the plan leads to it');
select set_config('role', 'postgres', true);
select results_eq($$ select p.display_name, n.payload - array['starts_at', 'amount_cents'] from public.notifications n join public.profiles p on p.id = n.user_id where n.type = 'expense_created' order by 1 $$,
  $$ values ('Jogador 28', '{"team": "Equipa a", "kind": "plan", "payer": "Jogador 29", "months": 1, "plays": true, "guests": 0}'::jsonb), ('Jogador 30', '{"team": "Equipa a", "kind": "plan", "payer": "Jogador 29", "months": 1, "plays": true, "guests": 0}'::jsonb) $$, 'the others are told, as for the pitch');
select pg_temp.act_as(28);
select is(public.claim_share(pg_temp.id('x1'), true), 'claimed_paid', 'and say they''ve paid');
select is_empty('select * from public.my_guest_payments()', 'it isn''t mistaken for a game someone was found for');
select pg_temp.act_as(29);
select is(public.settle_share((select id from public.expense_shares where expense_id = pg_temp.id('x1') and user_id = pg_temp.uid(28)), 'received'), 'confirmed', 'whoever paid confirms');
select is((select people from public.remind_expense(pg_temp.id('x1'))), 1, 'and reminds who''s left');
select pg_temp.pay('s2', 'a', 29, 1);
select pg_temp.refund('s2', 1000);
select pg_temp.act_as(29);
select throws_ok($$ select public.record_plan_expense(pg_temp.id('s2'), array[pg_temp.uid(28)]) $$, 'P0001', 'payment_refunded', 'a payment given back isn''t split');
select throws_ok($$ insert into public.expenses (team_id, total_cents, payer_name) values (pg_temp.id('a'), 100, 'x') $$, '42501', null, 'expenses are still read-only');
select set_config('role', 'postgres', true);
select throws_ok($$ insert into public.expenses (team_id, total_cents, payer_name) values (pg_temp.id('a'), 100, 'x') $$, '23514', null, 'an expense is about something');

-- ---------- what's kept ----------
delete from public.teams where id = pg_temp.id('a');
delete from auth.users where id = pg_temp.uid(29);
select results_eq($$ select team_id is null, team_name, payer_id is null, payer_name, amount_cents from private.plan_payments where id = pg_temp.id('s1') $$, $$ values (true, 'Equipa a', true, 'Jogador 29', 1000) $$, 'the payment outlives the team and the account');
select is(pg_temp.confirm('s1'), 'already', 'and Stripe can still say it again');

select * from finish();
rollback;
