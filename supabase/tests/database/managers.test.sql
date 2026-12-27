-- The Gestor dashboard: who gets in, activating and ending plans by hand, asking for the plan, and the numbers
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(154);

-- On this computer there may be teams, alerts, devices, Gestores and a sender already. These tests start without any, and switched off.
delete from public.teams;
delete from public.notifications;
delete from private.plan_payments;
delete from private.trials;
delete from private.push_subscriptions;
delete from private.managers;
delete from private.manager_log;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';
update private.billing set launch_at = null, online_payments = false;

-- Ana is admin, Bruno is captain, Carla and Diogo are members. Eva owns the app and Fábio is a Gestor: neither is in a team.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@test.local' from generate_series(1, 41) n;
insert into public.profiles (id, display_name, position, created_at)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    coalesce((array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo'])[n], 'Jogador ' || n), 'mid', '2036-01-01'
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
-- Fixed winter days, when Portugal and UTC have the same time: day 0 is Sunday, 1 February 2037.
create function pg_temp.d(day int) returns date language sql immutable as $$ select date '2037-02-01' + day $$;
create function pg_temp.at(day int, clock time) returns timestamptz language sql stable as $$ select (pg_temp.d(day) + clock) at time zone 'Europe/Lisbon' $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(day int, clock time default '12:00') returns void language sql as $$ select set_config('test.now', pg_temp.at(day, clock)::text, true) $$;
/* So that two things never happen at the same moment. */
create function pg_temp.tick() returns void language sql as $$ select set_config('test.now', (current_setting('test.now')::timestamptz + interval '1 minute')::text, true) $$;
create function pg_temp.launch(at timestamptz) returns void language sql security definer as $$ update private.billing set launch_at = at $$;
create function pg_temp.online(yes boolean) returns void language sql security definer as $$ update private.billing set online_payments = yes $$;
create function pg_temp.testing(team text, yes boolean) returns void language sql security definer as
  $$ insert into private.team_billing (team_id, testing) values (pg_temp.id(team), yes) on conflict (team_id) do update set testing = yes $$;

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
/* Fábio activates it. A new id each time, kept under that name. */
create function pg_temp.activate(name text, team text, months int, packs int default 0, cents int default null, free boolean default false, note text default null, request uuid default null) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.act_as(6);
  v := public.activate_plan(pg_temp.keep(name, gen_random_uuid()), pg_temp.id(team), months, packs, free, coalesce(cents, months * (1000 + 300 * packs)), note, request);
  perform pg_temp.tick();
  return v;
end $$;
create function pg_temp.stop(team text, note text default null) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(6);
  perform public.end_plan(pg_temp.id(team), note);
  perform pg_temp.tick();
end $$;
create function pg_temp.ask(team text, n int, months int, packs int default 0) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  perform public.request_plan(pg_temp.id(team), months, packs, true);
  perform pg_temp.tick();
end $$;
create function pg_temp.last_day(team text) returns date language sql security definer as $$ select last_day from private.plan_of(pg_temp.id(team)) $$;
create function pg_temp.paused(team text) returns boolean language sql security definer as $$ select paused from private.plan_of(pg_temp.id(team)) $$;
create function pg_temp.on_trial(team text) returns boolean language sql security definer as $$ select on_trial from private.plan_of(pg_temp.id(team)) $$;
create function pg_temp.places(team text) returns int language sql security definer as $$ select private.member_limit(pg_temp.id(team)) $$;
/* The days each payment covers, in days from day 0: "16-43, 44-74". */
create function pg_temp.periods(team text) returns text language sql security definer as
  $$ select coalesce(string_agg((from_day - pg_temp.d(0)) || '-' || (to_day - pg_temp.d(0)), ', ' order by from_day), '') from private.plan_periods(pg_temp.id(team)) $$;
create function pg_temp.request(team text) returns uuid language sql security definer as $$ select id from private.plan_requests where team_id = pg_temp.id(team) and closed_at is null $$;
create function pg_temp.requests(team text) returns text language sql security definer as
  $$ select string_agg(months || '+' || packs || ' ' || coalesce(outcome, 'open'), ', ' order by created_at) from private.plan_requests where team_id = pg_temp.id(team) $$;
/* As that person sees it. */
create function pg_temp.plan(team text, n int) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  return public.team_plan(pg_temp.id(team));
end $$;
create function pg_temp.seen(team text) returns jsonb language plpgsql as $$
begin
  perform pg_temp.act_as(6);
  return public.manager_team(pg_temp.id(team));
end $$;
create function pg_temp.stats() returns jsonb language plpgsql as $$
begin
  perform pg_temp.act_as(6);
  return public.manager_stats();
end $$;
/* Which plan alerts exist: "Ana plan_activated". */
create function pg_temp.alerts() returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name || ' ' || n.type, ', ' order by n.created_at, p.display_name), '')
  from public.notifications n join public.profiles p on p.id = n.user_id where n.type like 'plan_%' $$;
create function pg_temp.forget_alerts() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.sent() returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(i order by i ->> 'email'), '[]') from jsonb_array_elements(private.claim_notifications(private.secret('notifications_key')) -> 'items') i $$;
create function pg_temp.log_says() returns text language sql security definer as $$
  select string_agg(concat_ws(' ', manager_name, action, team_name, person_name, months || 'm', packs || 'p', cents, note), ', ' order by at) from private.manager_log $$;

-- ---------- who gets in ----------
select is_empty(
  $$ select grantee || ' ' || table_name from information_schema.role_table_grants where table_schema = 'private'
     and table_name in ('managers', 'plan_ends', 'plan_requests', 'manager_log') and grantee in ('anon', 'authenticated', 'service_role') $$,
  'nobody reaches these tables directly');
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.proname in ('request_plan', 'my_manager_role', 'manager_stats', 'manager_teams', 'manager_team', 'manager_log',
       'activate_plan', 'end_plan', 'refund_by_hand', 'dismiss_plan_request', 'list_managers', 'add_manager', 'remove_manager') and has_function_privilege('anon', p.oid, 'execute') $$,
  'logged-out visitors can call none of the functions');
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname in ('plan_facts', 'plan_history', 'open_request', 'pays_online', 'check_plan', 'resume_series', 'write_manager_log', 'require_manager', 'require_owner', 'plan_ends_that_count')
       and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'nor can anyone call the inner ones');

select pg_temp.time_is(-40);
select pg_temp.new_team('t', 1);
select pg_temp.join('t', 2), pg_temp.join('t', 3), pg_temp.join('t', 4);
select public.set_captain(pg_temp.id('t'), pg_temp.uid(2));
reset role;
insert into private.managers (user_id, is_owner) values (pg_temp.uid(5), true);
select throws_ok($$ insert into private.managers (user_id, is_owner) values (pg_temp.uid(7), true) $$, '23505', null, 'the app has only one owner');

create function pg_temp.refused(n int) returns setof text language plpgsql as $$
declare v text;
begin
  perform pg_temp.act_as(n);
  foreach v in array array['manager_stats()', 'manager_teams()', format('manager_team(%L)', pg_temp.id('t')), 'manager_log()',
    format('activate_plan(gen_random_uuid(), %L, 1, 0, false, 1000, null)', pg_temp.id('t')), format('activate_plan(gen_random_uuid(), %L, 0, 0, true, 0, null)', pg_temp.id('t')),
    format('end_plan(%L, null)', pg_temp.id('t')), 'refund_by_hand(gen_random_uuid(), 1, null)', 'dismiss_plan_request(gen_random_uuid())',
    'list_managers()', 'add_manager(''m7@test.local'')', format('remove_manager(%L)', pg_temp.uid(5))] loop
    begin
      execute 'select public.' || v;
      return next v || ' was let in';
    exception when insufficient_privilege then
      if sqlerrm <> 'not_manager' then
        return next v || ' ' || sqlerrm;
      end if;
    end;
  end loop;
end $$;
select is_empty($$ select * from pg_temp.refused(1) $$, 'a team''s admin is refused everything');
select is_empty($$ select * from pg_temp.refused(2) $$, 'so is a captain');
select is_empty($$ select * from pg_temp.refused(3) $$, 'and a member');
select is_empty($$ select * from pg_temp.refused(6) $$, 'and someone who isn''t a Gestor yet');
select is(public.my_manager_role(), null, 'who has no role here');

select pg_temp.act_as(5);
select is(public.my_manager_role(), 'owner', 'the owner knows it');
select throws_ok($$ select public.add_manager('nobody@test.local') $$, 'P0001', 'person_not_found', 'only someone with an account can be a Gestor');
select throws_ok($$ select public.add_manager('m41@test.local') $$, 'P0001', 'person_not_found', 'and who has finished signing up');
select lives_ok($$ select public.add_manager('  M6@Test.local ') $$, 'the owner adds one by email, however it''s written');
select pg_temp.tick();
select lives_ok($$ select public.add_manager('m6@test.local') $$, 'twice does nothing');
select results_eq($$ select name, email, is_owner from public.list_managers() $$, $$ values ('Eva', 'm5@test.local', true), ('Fábio', 'm6@test.local', false) $$, 'the owner sees who they are');
select pg_temp.act_as(6);
select is(public.my_manager_role(), 'manager', 'the new one is in');
select throws_ok($$ select public.add_manager('m7@test.local') $$, '42501', 'not_manager', 'but a Gestor can''t choose others');
select throws_ok($$ select public.list_managers() $$, '42501', 'not_manager', 'nor see who they are');
select throws_ok($$ select public.remove_manager(pg_temp.uid(5)) $$, '42501', 'not_manager', 'nor take anyone out');
select pg_temp.act_as(5);
select public.add_manager('m7@test.local');
select pg_temp.tick();
select public.remove_manager(pg_temp.uid(7));
select pg_temp.tick();
select public.remove_manager(pg_temp.uid(5));
select is(public.my_manager_role(), 'owner', 'the owner can''t take themselves out');
select is_empty($$ select * from pg_temp.refused(7) $$, 'one who was taken out is refused everything again');
select is(pg_temp.log_says(), 'Eva manager_added Fábio, Eva manager_added Gil, Eva manager_removed Gil', 'the list says who added and removed whom');

-- ---------- what a Gestor sees, and nothing else ----------
select pg_temp.act_as(6);
select results_eq($$ select k from jsonb_object_keys(public.manager_teams() -> 0) k order by k $$,
  array['admin', 'city', 'created_at', 'free', 'last_day', 'launch_day', 'members', 'on', 'on_trial', 'online', 'pack_months', 'packs', 'packs_ahead', 'places', 'request', 'team'], 'the list of teams has only this');
select results_eq($$ select k from jsonb_object_keys(public.manager_team(pg_temp.id('t'))) k order by k $$,
  array['admin', 'city', 'created_at', 'free', 'last_day', 'launch_day', 'launched', 'log', 'members', 'on', 'on_trial', 'online', 'pack_months', 'packs', 'packs_ahead', 'payments', 'places', 'request', 'team'], 'and one team only this');
select is(public.manager_teams() -> 0 -> 'admin', '{"name": "Ana", "email": "m1@test.local"}', 'of people, only the admin''s name and email');
select throws_ok($$ select public.manager_team(gen_random_uuid()) $$, 'P0001', 'team_not_found', 'a team that''s gone');
select is_empty($$ select id from public.teams $$, 'a Gestor still can''t open a team they aren''t in');
select throws_ok($$ select public.team_plan(pg_temp.id('t')) $$, 'P0001', 'not_member', 'nor its plan as a member would');

-- ---------- before the launch ----------
select pg_temp.time_is(-30);
select throws_ok($$ select pg_temp.stop('t') $$, 'P0001', 'nothing_to_end', 'with nothing activated there''s nothing to end');
select is(pg_temp.activate('a1', 't', 1, 1), 'done', 'a team can already be activated');
select is(pg_temp.places('t'), 20, 'its extra places are there at once');
select is(pg_temp.alerts(), '', 'nobody gets an alert, because nothing changed for them');
select pg_temp.time_is(10);
select is(pg_temp.places('t'), 20, 'more than a month later the places are still there');
select is((pg_temp.seen('t') ->> 'pack_months')::int, 1, 'and the month hasn''t been used');
select pg_temp.new_team('free', 8);
select pg_temp.new_team('changed', 9);
select pg_temp.activate('f1', 'free', 0, 2, free => true), pg_temp.activate('c1', 'changed', 3, 1);
select is(pg_temp.places('free'), 25, 'a team that''s free for good can have extra places');
select is(pg_temp.places('changed'), 20, 'this one has 5');
select pg_temp.stop('changed', 'Enganei-me');
select is(pg_temp.places('changed'), 15, 'ending it takes them back');
select is(pg_temp.periods('changed'), '', 'and the months too');
select pg_temp.stop('free');
select is(pg_temp.places('free'), 15, 'as with one that was free');
select throws_ok($$ select pg_temp.stop('free') $$, 'P0001', 'nothing_to_end', 'and there''s nothing left to end');

-- The plan starts on day 20: for teams from before, the free days go up to day 35.
select pg_temp.launch(pg_temp.at(20, '00:00'));
select pg_temp.time_is(20);
select is(pg_temp.last_day('changed') - pg_temp.d(0), 35, 'what was ended before the launch doesn''t take away the 15 free days');
select is(pg_temp.last_day('free') - pg_temp.d(0), 35, 'nor for one that was free');
select is(pg_temp.on_trial('free'), true, 'it''s on trial like the others');
select is(pg_temp.periods('t'), '36-66', 'the month that was waiting starts after the free days');
select is(pg_temp.places('t'), 20, 'with its places all along');

-- ---------- activating ----------
select is(pg_temp.activate('c2', 'changed', 2, 0, note => 'MB WAY, 10 jan'), 'done', 'a team on trial');
select is(pg_temp.periods('changed'), '36-96', 'the months start after its free days');
select is(pg_temp.on_trial('changed'), false, 'it counts as paid');
select pg_temp.activate('c3', 'changed', 1);
select is(pg_temp.periods('changed'), '36-96, 97-127', 'more months go on from there');
select is((select public.activate_plan(pg_temp.id('c3'), pg_temp.id('changed'), 1, 0, false, 1000, null)), 'already', 'sent twice, it counts once');
select is(pg_temp.periods('changed'), '36-96, 97-127', 'and nothing was added');
select throws_ok($$ select pg_temp.activate('x', 'changed', 0, 0) $$, '23514', 'bad_plan', 'nothing isn''t a plan');
select throws_ok($$ select pg_temp.activate('x', 'changed', 13) $$, '23514', 'bad_plan', 'nor 13 months');
select throws_ok($$ select pg_temp.activate('x', 'changed', 1, 4) $$, '23514', 'bad_plan', 'nor 20 extra places');
select throws_ok($$ select pg_temp.activate('x', 'changed', 1, 0, -1) $$, '23514', 'bad_plan', 'nor less than nothing');
select throws_ok($$ select public.activate_plan(gen_random_uuid(), pg_temp.id('changed'), 1, 0, false, null, null) $$, '23514', 'bad_plan', 'how much has to be said');
select throws_ok($$ select public.activate_plan(gen_random_uuid(), gen_random_uuid(), 1, 0, false, 1000, null) $$, 'P0001', 'team_not_found', 'nor for a team that''s gone');
select pg_temp.activate('c4', 'changed', 0, 1, 1200);
select is(pg_temp.places('changed'), 20, 'extra places alone, until the end of what it has');
select throws_ok($$ select pg_temp.activate('x', 'changed', 0, 3, 100) $$, 'P0001', 'too_many_packs', 'at most 3 packs');
select throws_ok($$ select pg_temp.activate('x', 'free', 0, 1, 100) $$, '23514', 'bad_plan', 'a team on trial needs months to have more places');
select is(pg_temp.plan('changed', 9) -> 'payments' -> 2, jsonb_build_object('id', pg_temp.id('c2'), 'paid_at', pg_temp.plan('changed', 9) -> 'payments' -> 2 -> 'paid_at', 'months', 2, 'packs', 0, 'cents', 2000, 'by_hand', true,
  'from_day', pg_temp.d(36), 'to_day', pg_temp.d(96), 'refunded_cents', null, 'payer', 'Jogador 9', 'is_mine', true, 'expense_id', null), 'the admin sees it as theirs, and that it was by hand');
select ok(not pg_temp.plan('changed', 9)::text like '%MB WAY%', 'but not the Gestor''s note');
select is(pg_temp.alerts(), 'Jogador 9 plan_activated, Jogador 9 plan_activated, Jogador 9 plan_activated', 'and gets an alert each time');
select pg_temp.forget_alerts();

-- ---------- splitting it ----------
select pg_temp.join('changed', 10), pg_temp.join('changed', 11);
select pg_temp.act_as(9);
select lives_ok($$ select public.record_plan_expense(pg_temp.id('c2'), array[pg_temp.uid(9), pg_temp.uid(10), pg_temp.uid(11)]) $$, 'the admin splits it across the team as usual');
select is((select sum(amount_cents)::int from public.expense_shares), 2000, 'which add up to what was paid');
select pg_temp.activate('gift', 'changed', 1, 0, 0);
select pg_temp.act_as(9);
select throws_ok($$ select public.record_plan_expense(pg_temp.id('gift'), array[pg_temp.uid(9), pg_temp.uid(10)]) $$, 'P0001', 'nobody_to_split', 'an offer has nothing to split');
select ok(not (pg_temp.seen('changed') -> 'payments')::text like '%expense_id%', 'and a Gestor doesn''t see whether it was split');

-- ---------- ending ----------
-- 'changed' has months ahead, and 5 extra places since day 20. It ends on day 50.
select pg_temp.time_is(50);
select pg_temp.forget_alerts();
select pg_temp.stop('changed', 'Não pagaram');
select is(pg_temp.last_day('changed') - pg_temp.d(0), 50, 'ending the plan makes today the last day');
select is(pg_temp.periods('changed'), '20-50, 36-50', 'also for the months still to come');
select is(pg_temp.alerts(), '', 'nobody gets an alert that day');
select throws_ok($$ select pg_temp.stop('changed') $$, 'P0001', 'nothing_to_end', 'ending it again does nothing');
select pg_temp.time_is(53, '23:00');
select is(pg_temp.paused('changed'), false, 'three days later it still works');
select pg_temp.time_is(54);
select is(pg_temp.paused('changed'), true, 'on the fourth it''s paused');
select throws_ok($$ select pg_temp.stop('changed') $$, 'P0001', 'nothing_to_end', 'and there''s nothing to end');
select is(pg_temp.last_day('changed') - pg_temp.d(0), 50, 'so its last day doesn''t move');
reset role;
select private.queue_plan_reminders();
select ok(pg_temp.alerts() like '%Jogador 9 plan_paused%', 'the admin gets the usual alert');
select is((select payload -> 'online' from public.notifications where type = 'plan_paused' and user_id = pg_temp.uid(9)), 'false', 'which knows that it can''t be paid online');
select pg_temp.forget_alerts();

select pg_temp.activate('c5', 'changed', 1);
select is(pg_temp.periods('changed'), '20-50, 36-50, 54-84', 'activated again once paused, it starts today');
select pg_temp.stop('changed');
select pg_temp.activate('c6', 'changed', 1);
select is(pg_temp.periods('changed'), '20-50, 36-50, 54-54, 55-85', 'activated again on the day it ended, it starts the day after, with the whole month');

-- The team that was free before the launch: its trial ended on day 35, long ago.
select is(pg_temp.paused('free'), true, 'the one that was free had its trial, and paused');
select pg_temp.activate('f2', 'free', 0, 1, free => true, note => 'O meu grupo');
select is(pg_temp.paused('free'), false, 'free for good, it works again');
select is(pg_temp.places('free'), 20, 'with 5 extra places');
select throws_ok($$ select pg_temp.activate('x', 'free', 3) $$, 'P0001', 'team_is_free', 'a free team can''t be given months');
select pg_temp.activate('f3', 'free', 0, 3, free => true);
select is(pg_temp.places('free'), 30, 'but its places can change');
select pg_temp.time_is(100);
select pg_temp.stop('free');
select is(pg_temp.last_day('free') - pg_temp.d(0), 100, 'when it stops being free, that''s its last day');
select is(pg_temp.paused('free'), false, 'and not one from long ago');
select is(pg_temp.on_trial('free'), false, 'it isn''t on trial');
select pg_temp.time_is(103);
select is(pg_temp.paused('free'), false, 'it has the 3 extra days');
select pg_temp.time_is(104);
select is(pg_temp.paused('free'), true, 'and then the pause');

-- A second team, which never had any free days.
select pg_temp.new_team('second', 8);
select is(pg_temp.last_day('second'), null, 'a second team has no days at all');
select pg_temp.activate('s1', 'second', 1);
select is(pg_temp.periods('second'), '104-134', 'activated, it starts today');
select pg_temp.time_is(110);
select pg_temp.stop('second');
select is(pg_temp.periods('second'), '104-110', 'ended, what it had stays as it was');
select pg_temp.activate('s2', 'second', 0, 0, free => true);
select pg_temp.time_is(120);
select pg_temp.stop('second');
select is(pg_temp.last_day('second') - pg_temp.d(0), 120, 'and after being free, the last day is the day it ended');

-- A trial.
select pg_temp.new_team('trial', 12);
select pg_temp.time_is(125);
select pg_temp.stop('trial');
select is(pg_temp.last_day('trial') - pg_temp.d(0), 125, 'a trial can be ended too');
select pg_temp.activate('t1', 'trial', 1);
select is(pg_temp.periods('trial'), '126-155', 'and the months after it start the next day');

-- ---------- money back ----------
select pg_temp.time_is(130);
select throws_ok($$ select public.refund_by_hand(pg_temp.id('t1'), 1001, null) $$, '23514', 'bad_plan', 'never more than was paid');
select throws_ok($$ select public.refund_by_hand(pg_temp.id('t1'), 0, null) $$, '23514', 'bad_plan', 'nor nothing');
select lives_ok($$ select public.refund_by_hand(pg_temp.id('t1'), 700, 'Cancelaram') $$, 'part of it is given back');
select is(pg_temp.last_day('trial') - pg_temp.d(0), 130, 'and what was paid ends that day');
select throws_ok($$ select public.refund_by_hand(pg_temp.id('t1'), 1, null) $$, 'P0001', 'payment_refunded', 'only once');
select lives_ok($$ select public.refund_by_hand(pg_temp.id('gift'), 0, null) $$, 'an offer is undone with nothing to give back');
reset role;
insert into private.plan_payments (id, team_id, team_name, payer_id, payer_name, months, amount_cents, consent_at, created_at, paid_at, payment_intent)
  values (pg_temp.keep('stripe', gen_random_uuid()), pg_temp.id('t'), 'Equipa t', pg_temp.uid(1), 'Ana', 1, 1000, pg_temp.at(130, '10:00'), pg_temp.at(130, '10:00'), pg_temp.at(130, '10:00'), 'pi_x');
select pg_temp.act_as(6);
select throws_ok($$ select public.refund_by_hand(pg_temp.id('stripe'), 1000, null) $$, 'P0001', 'payment_not_found', 'one paid with Stripe is given back there');

-- ---------- asking for the plan ----------
select pg_temp.time_is(200);
select pg_temp.forget_alerts();
select is(pg_temp.plan('t', 1) -> 'online', 'false', 'a team knows that it can''t pay online');
select throws_ok($$ select public.start_plan_payment(pg_temp.id('t'), 1, 0, true) $$, 'P0001', 'payments_unavailable', 'and the database refuses it too');
select throws_ok($$ select public.request_plan(pg_temp.id('t'), 3, 1, false) $$, 'P0001', 'no_consent', 'asking needs the box ticked');
select throws_ok($$ select public.request_plan(pg_temp.id('t'), 0, 0, true) $$, '23514', 'bad_plan', 'and something to ask for');
select throws_ok($$ select pg_temp.ask('t', 2, 3) $$, '42501', 'not_admin', 'only the admin asks');
select lives_ok($$ select pg_temp.ask('t', 1, 3, 1) $$, 'the admin asks for 3 months and 5 places');
select is((pg_temp.plan('t', 1) -> 'request') - array['id', 'asked_at'], '{"months": 3, "packs": 1, "cents": 3900}', 'and sees what was asked');
select is(pg_temp.plan('t', 2) -> 'request', 'null', 'the rest of the team doesn''t');
select is((pg_temp.seen('t') -> 'request') - array['id', 'asked_at'], '{"months": 3, "packs": 1, "cents": 3900}', 'the Gestor does');
select is(pg_temp.alerts(), 'Eva plan_requested, Fábio plan_requested', 'every Gestor gets an alert');
select pg_temp.ask('t', 1, 3, 1);
select is(pg_temp.requests('t'), '3+1 open', 'asking for the same again does nothing');
select pg_temp.keep('old', pg_temp.request('t'));
select pg_temp.ask('t', 1, 6);
select is(pg_temp.requests('t'), '3+1 replaced, 6+0 open', 'asking for something else takes its place');
select is((select jsonb_agg(i -> 'payload' ->> 'months' || ' ' || (i ->> 'email')) from jsonb_array_elements(pg_temp.sent()) i), '["6 m5@test.local", "6 m6@test.local"]', 'only the last one is sent, by email too');
select throws_ok($$ select pg_temp.activate('x', 't', 3, 1, request => pg_temp.id('old')) $$, 'P0001', 'request_closed', 'activating from the old one is refused');
select pg_temp.keep('done', pg_temp.request('t'));
select is(pg_temp.activate('r1', 't', 6, request => pg_temp.id('done')), 'done', 'from the open one it works');
select throws_ok($$ select pg_temp.activate('x', 't', 6, request => pg_temp.id('done')) $$, 'P0001', 'request_closed', 'a second Gestor can''t do it again');
select is(pg_temp.requests('t'), '3+1 replaced, 6+0 activated', 'and it''s settled');
reset role;
select is((select consent_at is not null from private.plan_payments where id = pg_temp.id('r1')), true, 'the payment keeps that they asked for it to start');
select is((select consent_at from private.plan_payments where id = pg_temp.id('t1')), null, 'and one nobody asked for doesn''t pretend to');
select is((select jsonb_agg((i ->> 'type') || ' ' || (i ->> 'email')) from jsonb_array_elements(pg_temp.sent()) i), '["plan_activated m1@test.local"]', 'the admin hears that it''s done');

select pg_temp.ask('t', 1, 2);
select throws_ok($$ select pg_temp.ask('t', 1, 4) $$, 'P0001', 'too_many_requests', 'three requests a day are enough');
select pg_temp.act_as(6);
select lives_ok($$ select public.dismiss_plan_request(pg_temp.request('t')) $$, 'a Gestor dismisses one');
select throws_ok($$ select public.dismiss_plan_request(pg_temp.id('old')) $$, 'P0001', 'request_closed', 'only if it''s open');
select is(pg_temp.sent(), '[]', 'and its alert doesn''t go out any more');

-- Late at night it waits for the morning, and what's no longer true isn't sent.
select pg_temp.time_is(202, '23:30');
select pg_temp.activate('n1', 't', 1);
select is(pg_temp.sent(), '[]', 'nobody is told at 23:30');
select pg_temp.stop('t');
select pg_temp.time_is(203, '09:05');
select is(pg_temp.sent(), '[]', 'nor in the morning, if it ended meanwhile');

-- With Stripe on, or for a team trying it out.
select pg_temp.testing('t', true);
select pg_temp.act_as(1);
select is((public.start_plan_payment(pg_temp.id('t'), 1, 0, true) ->> 'cents')::int, 1000, 'a team that''s trying Stripe out can use it before the others');
select pg_temp.testing('t', false), pg_temp.online(true);
select pg_temp.time_is(204);
select pg_temp.ask('t', 1, 1);
select pg_temp.act_as(1);
select pg_temp.keep('paid', (public.start_plan_payment(pg_temp.id('t'), 1, 0, true) ->> 'id')::uuid);
select pg_temp.act_as_server();
select is(public.confirm_plan_payment(pg_temp.id('paid'), 'cs_1', 'pi_1', 1000, 'eur', pg_temp.at(204, '12:30')), 'paid', 'someone who asked and then paid online');
select is(pg_temp.request('t'), null, 'has nothing left to ask for');

-- ---------- the pause and the weekly games ----------
select pg_temp.time_is(215);
select pg_temp.act_as(6);
select is(pg_temp.paused('trial'), true, 'a paused team');
reset role;
insert into public.venues (id, team_id, name, address) values (pg_temp.keep('v', gen_random_uuid()), pg_temp.id('trial'), 'Campo', '');
alter table public.event_series disable trigger event_series_not_paused;
insert into public.event_series (team_id, kind, starts_on, start_time, duration_minutes, venue_id, min_players, cost_cents, deadline_hours, created_by) values (pg_temp.id('trial'), 'game', current_date + 1, '20:00', 60, pg_temp.id('v'), 10, 0, 24, pg_temp.uid(12));
alter table public.event_series enable trigger event_series_not_paused;
select is((select count(*)::int from public.events where team_id = pg_temp.id('trial')), 0, 'has no new weekly games');
select pg_temp.activate('w1', 'trial', 1);
reset role;
select is((select count(*)::int from public.events where team_id = pg_temp.id('trial')), 4, 'and activating it creates them');

-- ---------- the numbers ----------
-- From here on, a clean slate: Sunday, day 700. The week started on day 694.
delete from public.teams;
delete from private.plan_payments;
delete from public.notifications;
delete from private.manager_log;
update private.billing set launch_at = pg_temp.at(600, '00:00'), online_payments = false;
select pg_temp.time_is(650);
select pg_temp.new_team('one', 1), pg_temp.new_team('two', 2);
select pg_temp.time_is(699);
select pg_temp.new_team('three', 3), pg_temp.new_team('four', 4), pg_temp.new_team('trying', 13);
select pg_temp.testing('trying', true);
select pg_temp.activate('m1', 'one', 3), pg_temp.activate('m2', 'one', 1, 0, 0), pg_temp.activate('m3', 'four', 0, 0, free => true), pg_temp.activate('m4', 'trying', 2);
-- 'four' is free for good, and that alone doesn't say whether the plan started for everyone. The page has to know, to say what ending it does.
select results_eq($$ select t, (pg_temp.seen(t) ->> 'launched')::boolean from unnest(array['one', 'four', 'trying']) t $$, $$ values ('one', true), ('four', true), ('trying', true) $$, 'after the launch, it says so for every team');
select pg_temp.launch(pg_temp.at(900, '00:00'));
select results_eq($$ select t, (pg_temp.seen(t) ->> 'launched')::boolean from unnest(array['one', 'four', 'trying']) t $$, $$ values ('one', false), ('four', false), ('trying', true) $$, 'before it, only for one that''s trying it out');
select pg_temp.launch(pg_temp.at(600, '00:00'));
select pg_temp.time_is(700);
reset role;
insert into private.plan_payments (team_id, team_name, payer_name, months, amount_cents, consent_at, created_at, paid_at, payment_intent, refunded_at, refunded_cents)
  values (null, 'Fechada', 'Zé', 6, 6000, pg_temp.at(660, '10:00'), pg_temp.at(660, '10:00'), pg_temp.at(660, '10:00'), 'pi_y', pg_temp.at(662, '10:00'), 6000);
-- Two games in the past, one of them cancelled, and one still to come.
insert into public.venues (id, team_id, name, address) values (pg_temp.keep('v1', gen_random_uuid()), pg_temp.id('one'), 'Campo', '');
insert into public.events (id, team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, status, created_by, created_at)
  select pg_temp.keep('g' || d, gen_random_uuid()), pg_temp.id('one'), 'game', pg_temp.at(d, '10:00'), pg_temp.at(d, '11:00'), pg_temp.id('v1'), 10, 5000, 24, pg_temp.at(d - 1, '10:00'), s, pg_temp.uid(1), pg_temp.at(690, '10:00')
  from (values (693, 'scheduled'), (695, 'cancelled'), (702, 'scheduled')) x (d, s);
insert into public.expenses (id, team_id, event_id, total_cents, paid_by, payer_name, created_by, created_at) values (gen_random_uuid(), pg_temp.id('one'), pg_temp.id('g693'), 5000, pg_temp.uid(1), 'Ana', pg_temp.uid(1), pg_temp.at(694, '10:00'));
insert into public.expenses (team_id, plan_payment_id, plan_months, plan_packs, plan_paid_at, total_cents, paid_by, payer_name, created_by, created_at)
  values (pg_temp.id('one'), pg_temp.id('m1'), 3, 0, pg_temp.at(699, '12:00'), 3000, pg_temp.uid(1), 'Ana', pg_temp.uid(1), pg_temp.at(699, '13:00'));
insert into private.push_subscriptions (user_id, endpoint, p256dh, auth, gone_at)
  select pg_temp.uid(n), 'https://fcm.googleapis.com/' || k, repeat('B', 87), repeat('a', 22), g from (values (1, 'a', null), (1, 'b', null), (2, 'c', null), (3, 'd', pg_temp.at(690, '10:00'))) x (n, k, g);
-- Ana opened the app yesterday, Bruno 10 days ago. Carla logged in 20 days ago and logged out. Nobody else in the last month.
update auth.users set last_sign_in_at = pg_temp.at(500, '10:00');
update auth.users set last_sign_in_at = pg_temp.at(680, '10:00') where id = pg_temp.uid(3);
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at)
  select gen_random_uuid(), pg_temp.uid(n), pg_temp.at(500, '10:00'), pg_temp.at(500, '10:00'), pg_temp.at(d, '10:00') at time zone 'UTC' from (values (1, 699), (1, 640), (2, 690), (4, 600)) x (n, d);

select results_eq($$ select k from jsonb_object_keys(pg_temp.stats()) k order by k $$, array['active_people', 'active_teams', 'launch_day', 'launched', 'online', 'phones', 'plans', 'totals', 'weeks'], 'the numbers are only this');
select is(pg_temp.stats() -> 'plans', '{"free": 1, "trial": 1, "paid": 2, "paused": 1}', 'teams by plan');
select is(pg_temp.stats() -> 'totals' -> 'teams', '{"total": 5, "week": 3, "month": 3}', 'teams, and the new ones');
select is(pg_temp.stats() -> 'active_teams', '1', 'one had a game in the last 30 days');
select is(pg_temp.stats() -> 'active_people', '{"week": 1, "month": 3}', 'who opened the app');
select is(pg_temp.stats() -> 'phones', '{"devices": 3, "people": 2}', 'phones with notifications on');
select is(pg_temp.stats() -> 'totals' -> 'games', '{"total": 1, "week": 0, "month": 1}', 'games that were played');
select is(pg_temp.stats() -> 'totals' -> 'pitches', '{"total": 1, "week": 1, "month": 1}', 'pitch payments, without the plan''s');
select is(pg_temp.stats() -> 'totals' -> 'by_hand', '{"total": 3000, "week": 3000, "month": 3000}', 'money by hand, without the team that''s trying it out');
select is(pg_temp.stats() -> 'totals' -> 'stripe', '{"total": 6000, "week": 0, "month": 0}', 'money by Stripe, also from a team that closed');
select is(pg_temp.stats() -> 'totals' -> 'refunded', '{"total": 6000, "week": 0, "month": 0}', 'and what was given back');
select is(jsonb_array_length(pg_temp.stats() -> 'weeks'), 12, 'twelve weeks');
select is(pg_temp.stats() -> 'weeks' -> 11 ->> 'week', pg_temp.d(694)::text, 'the last one started on Monday');
select is(pg_temp.stats() -> 'weeks' -> 10 -> 'counts' -> 'games', '1', 'Sunday''s game is in the week before');
select is(pg_temp.stats() -> 'weeks' -> 11 -> 'counts', '{"teams": 3, "pitches": 1, "by_hand": 3000}', 'and this week has the rest');

-- ---------- what stays behind ----------
select pg_temp.act_as(6);
select is(pg_temp.log_says(), 'Fábio activated Equipa one 3m 0p 3000, Fábio activated Equipa one 1m 0p 0, Fábio freed Equipa four 0p, Fábio activated Equipa trying 2m 0p 2000', 'the list says it all');
reset role;
delete from public.teams where id = pg_temp.id('one');
delete from auth.users where id = pg_temp.uid(6);
select is((select manager_name || ' ' || team_name from private.manager_log order by at limit 1), 'Fábio Equipa one', 'and still does without the team or the Gestor');
select is((select count(*)::int from private.managers), 1, 'who deletes their account stops being a Gestor');

select * from finish();
rollback;
