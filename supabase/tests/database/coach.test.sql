-- The Coach: who can use it, how much, and what it gets to know (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(69);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from private.coach_months;
delete from vault.secrets where name = 'notifications_url';
select is((select state from private.coach) in ('off', 'gestores', 'everyone'), true, 'there''s one switch');
update private.coach set state = 'off', month_limit = 8000000, daily_messages = 20;

-- Ana and Bruno run a team, Ana as the admin and Bruno as the captain. Carla plays in it. Diogo has only an account. Eva is a Gestor.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 5) n;
insert into public.profiles (id, display_name, position, created_at)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva'])[n], 'mid', '2036-01-01'
  from generate_series(1, 5) n;
insert into private.managers (user_id, is_owner, added_at) values ('00000000-0000-0000-0000-000000000005', true, '2036-01-01');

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
create function pg_temp.server() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
create function pg_temp.act_as_owner() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as $$ select current_setting('test.now')::timestamptz $$;
create or replace function private.lisbon_today() returns date language sql stable set search_path = '' as $$ select private.lisbon_day(private.clock()) $$;
select set_config('test.now', '2037-02-10 12:00+00', true);

create function pg_temp.ask(n int, p_reserve bigint default 20000) returns jsonb language sql as $$ select public.start_coach_message(pg_temp.uid(n), p_reserve) $$;
/* One message, from the start to the end. Returns how many are left. */
create function pg_temp.say(n int, p_cost bigint default 1500) returns int language plpgsql as $$
declare v jsonb := pg_temp.ask(n);
begin
  perform public.finish_coach_message((v ->> 'id')::uuid, p_cost);
  return (v ->> 'left')::int;
end $$;
create function pg_temp.spent() returns bigint language sql security definer as $$ select coalesce(sum(spent), 0)::bigint from private.coach_months $$;

-- ---------- switched off ----------

select pg_temp.act_as(1);
select is(public.coach_status(), '{"on": false}', 'switched off, there''s nothing to see');
select throws_ok($$ select public.accept_coach(true) $$, 'P0001', 'coach_off', 'nor to accept');
select pg_temp.server();
select throws_ok($$ select pg_temp.ask(1) $$, 'P0001', 'coach_off', 'nor to ask');

-- ---------- only the Gestores ----------

select pg_temp.act_as_owner();
update private.coach set state = 'gestores';
select pg_temp.act_as(1);
select is(public.coach_status(), '{"on": false}', 'while only the Gestores try it, nobody else sees it');
select throws_ok($$ select public.accept_coach(true) $$, 'P0001', 'coach_off', 'or can turn it on');
select pg_temp.act_as(5);
select is(public.coach_status(), '{"on": true, "accepted": false, "knows_kept": false, "left": 20}', 'a Gestor does');
select lives_ok($$ select public.accept_coach(true) $$, 'and accepts');
select pg_temp.server();
select is(pg_temp.say(5), 19, 'and asks');
select throws_ok($$ select pg_temp.ask(1) $$, 'P0001', 'coach_off', 'the others still can''t, even through the function');

-- ---------- for everyone, if they're adults ----------

select pg_temp.act_as_owner();
update private.coach set state = 'everyone';
select pg_temp.act_as(1);
select is(public.coach_status(), '{"on": true, "accepted": false, "knows_kept": false, "left": 20}', 'then everyone sees it');
select pg_temp.server();
select throws_ok($$ select pg_temp.ask(1) $$, 'P0001', 'adults_only', 'but nobody asks before saying they''re 18 or older');
select pg_temp.act_as(1);
select throws_ok($$ select public.accept_coach(false) $$, 'P0001', 'adults_only', 'a no is a no');
select throws_ok($$ select public.accept_coach(null) $$, 'P0001', 'adults_only', 'and nothing isn''t a yes');
select is(public.coach_status() ->> 'accepted', 'false', 'neither counts');
select lives_ok($$ select public.accept_coach(true) $$, 'Ana says she is');
select lives_ok($$ select public.accept_coach(true) $$, 'twice is the same as once');
select is(public.coach_status(), '{"on": true, "accepted": true, "knows_kept": false, "left": 20}', 'it''s remembered');
select pg_temp.act_as(2);
select is(public.coach_status() ->> 'accepted', 'false', 'for her only');
select public.accept_coach(true);

-- ---------- who may not ----------

select throws_ok($$ select public.start_coach_message(pg_temp.uid(2), 1) $$, '42501', 'permission denied for function start_coach_message', 'nobody takes messages by hand');
select throws_ok($$ select public.finish_coach_message(gen_random_uuid(), 0) $$, '42501', 'permission denied for function finish_coach_message', 'or says what they cost');
select throws_ok($$ select private.start_coach_message(pg_temp.uid(2), 1) $$, '42501', 'permission denied for function start_coach_message', 'not even the inner ones');
select throws_ok($$ select private.coach_is_on(pg_temp.uid(5)) $$, '42501', 'permission denied for function coach_is_on', 'or asks about someone else');
select throws_ok($$ select * from private.coach $$, '42501', 'permission denied for table coach', 'the switch is out of reach');
select throws_ok($$ select * from private.coach_people $$, '42501', 'permission denied for table coach_people', 'so is who uses it');
select throws_ok($$ select * from private.coach_days $$, '42501', 'permission denied for table coach_days', 'and how much');
select throws_ok($$ select * from private.coach_months $$, '42501', 'permission denied for table coach_months', 'and what it costs');
select pg_temp.visitor();
select throws_ok($$ select public.coach_status() $$, '42501', 'permission denied for function coach_status', 'a visitor has no Coach');
select throws_ok($$ select public.accept_coach(true) $$, '42501', 'permission denied for function accept_coach', 'and can''t accept');
select throws_ok($$ select public.coach_context() $$, '42501', 'permission denied for function coach_context', 'or see what it knows');
select throws_ok($$ select public.start_coach_message(pg_temp.uid(1), 1) $$, '42501', 'permission denied for function start_coach_message', 'or ask');

-- ---------- 20 a day ----------

select pg_temp.server();
select is(pg_temp.spent(), 1500::bigint, 'the Gestor''s message is the only one so far, at what it really cost');
select is((select array_agg(pg_temp.say(1) order by n) from generate_series(1, 20) n), array[19,18,17,16,15,14,13,12,11,10,9,8,7,6,5,4,3,2,1,0], 'Ana has 20 in a day');
select throws_ok($$ select pg_temp.ask(1) $$, 'P0001', 'coach_day_over', 'and not one more');
select is(pg_temp.say(2), 19, 'Bruno''s are his own');
select is(pg_temp.spent(), 22 * 1500::bigint, 'a refused one costs nothing');
select pg_temp.act_as(1);
select is((public.coach_status() ->> 'left')::int, 0, 'the app knows there are none left');
select set_config('test.now', '2037-02-10 23:59:59+00', true);
select is((public.coach_status() ->> 'left')::int, 0, 'until the day is over');
select set_config('test.now', '2037-02-11 00:00+00', true);
select is((public.coach_status() ->> 'left')::int, 20, 'the next day, she has 20 again');

-- ---------- when it fails ----------

select pg_temp.server();
select is(pg_temp.say(1, 0), 19, 'the AI was never reached');
select pg_temp.act_as(1);
select is((public.coach_status() ->> 'left')::int, 20, 'so the message goes back to her');
select pg_temp.server();
select is(pg_temp.spent(), 22 * 1500::bigint, 'and nothing was spent');
create temp table one as select pg_temp.ask(1, 20000) as v;
select is(pg_temp.spent(), 22 * 1500::bigint + 20000, 'while an answer is on its way, the most it could cost counts');
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, 30000) from one $$, 'if it somehow cost more');
select is(pg_temp.spent(), 22 * 1500::bigint + 30000, 'the real cost counts');
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, 0) from one $$, 'settling twice');
select is(pg_temp.spent(), 22 * 1500::bigint + 30000, 'changes nothing');
select throws_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, -5) from one $$, '23514', 'bad_cost', 'a cost is never negative');
select throws_ok($$ select pg_temp.ask(1, 0) $$, '23514', 'bad_reserve', 'something is always set aside');

-- ---------- the month ----------

select pg_temp.act_as_owner();
update private.coach set month_limit = 100000;
update private.coach_months set spent = 80000;
select pg_temp.server();
create temp table two as select pg_temp.ask(2, 20000) as v;
select is(pg_temp.spent(), 100000::bigint, 'it goes up to the limit');
select throws_ok($$ select pg_temp.ask(1, 1) $$, 'P0001', 'coach_month_over', 'and not past it, not even by a little');
select pg_temp.act_as(1);
select is((public.coach_status() ->> 'left')::int, 19, 'whoever is told so doesn''t lose a message');
select pg_temp.server();
select public.finish_coach_message((v ->> 'id')::uuid, 1000) from two;
select is(pg_temp.spent(), 81000::bigint, 'once it''s known to have cost less');
create temp table room as select pg_temp.ask(1, 19000) as v;
select is((v ->> 'left')::int, 18, 'there''s room again') from room;
select public.finish_coach_message((v ->> 'id')::uuid, 1000) from room;
create temp table three as select pg_temp.ask(2, 10000) as v;
select pg_temp.act_as_owner();
select is(pg_temp.spent(), 92000::bigint, 'two answers later');
delete from auth.users where id = pg_temp.uid(5);
select is(pg_temp.spent(), 92000::bigint, 'an account that''s deleted takes nothing off what was spent');
select set_config('test.now', '2037-03-01 00:00+00', true);
select pg_temp.server();
select is(pg_temp.say(1, 500), 19, 'a new month starts from zero');
select pg_temp.act_as_owner();
select is((select array_agg(spent order by month) from private.coach_months), array[92000, 500]::bigint[], 'and the one before stays as it was');
select pg_temp.server();
select public.finish_coach_message((v ->> 'id')::uuid, 2000) from three;
select pg_temp.act_as_owner();
select is((select array_agg(spent order by month) from private.coach_months), array[84000, 500]::bigint[], 'an answer that ends after midnight counts in the month it was asked');

-- ---------- what it knows ----------

update private.coach set month_limit = 8000000;
select set_config('test.now', '2037-02-10 12:00+00', true);
select pg_temp.act_as(1);
select is(public.coach_context(), jsonb_build_object('user_id', pg_temp.uid(1), 'now', '2037-02-10 12:00', 'teams', '[]'::jsonb), 'without a team, it knows the day and nothing else');
select public.create_team('Quintas FC', 'Leiria');
select public.create_team('Outra Equipa', 'Leiria');
select pg_temp.act_as_owner();
create temp table t as select (select id from public.teams where name = 'Quintas FC') as id, (select id from public.teams where name = 'Outra Equipa') as other;
grant select on t to authenticated;
update public.teams set created_at = '2037-01-01' where id = (select id from t);
insert into public.team_members (team_id, user_id) select id, pg_temp.uid(n) from t, generate_series(2, 3) n;
update public.teams set captain_id = pg_temp.uid(2) where id = (select id from t);
insert into public.venues (id, team_id, name, address) select md5('v')::uuid, id, 'Pavilhão Pousos', 'Rua X, Leiria' from t;
insert into public.events (id, team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, status)
  select md5(x.name)::uuid, t.id, x.kind, x.at::timestamptz, x.at::timestamptz + interval '60 min', md5('v')::uuid, 10, x.cents, 24, x.at::timestamptz - interval '24 hours', x.status
  from t, (values ('old', 'game', '2037-01-08 21:00+00', 5000, 'scheduled'), ('last', 'game', '2037-02-04 21:00+00', 4500, 'scheduled'), ('off', 'game', '2037-02-05 21:00+00', 4500, 'cancelled'),
    ('next', 'training', '2037-02-12 20:30+00', 4000, 'scheduled'), ('later', 'game', '2037-02-19 21:00+00', 5000, 'scheduled')) x (name, kind, at, cents, status);
select pg_temp.act_as(1);
select is((public.coach_context((select id from t)) #> '{teams,0}') - 'plan'::text, jsonb_build_object('id', (select id from t), 'name', 'Quintas FC', 'admin', true, 'captain', false, 'paused', false, 'weekly', false,
    'next', '[{"kind": "training", "at": "2037-02-12 20:30", "venue": "Pavilhão Pousos"}, {"kind": "game", "at": "2037-02-19 21:00", "venue": "Pavilhão Pousos"}]'::jsonb,
    'usual', '{"venue": "Pavilhão Pousos", "address": "Rua X, Leiria", "time": "20:30", "duration": 60, "min_players": 10, "cost_cents": 4000, "deadline_hours": 24}'::jsonb,
    'unpaid', jsonb_build_array(jsonb_build_object('id', md5('last')::uuid, 'kind', 'game', 'at', '2037-02-04 21:00', 'venue', 'Pavilhão Pousos', 'cost_cents', 4500))),
  'the next games, the usual ones, and the ones to split: not the cancelled one, nor one from over 30 days ago');
select is((select array_agg(x ->> 'name' order by n) from jsonb_array_elements(public.coach_context((select other from t)) -> 'teams') with ordinality e (x, n)), array['Outra Equipa', 'Quintas FC'], 'the team on screen comes first');
select ok(public.coach_context()::text !~ 'Bruno|Carla|@', 'and it never gets anyone''s name or email');
select is(jsonb_typeof(public.coach_context((select id from t)) #> '{teams,0,plan}'), 'object', 'the admin''s has how the plan stands');
select pg_temp.act_as(3);
select is(public.coach_context((select other from t)) -> 'teams' -> 0 ->> 'name', 'Quintas FC', 'Carla asks for a team that isn''t hers, and gets only her own');
select is(jsonb_array_length(public.coach_context((select other from t)) -> 'teams'), 1, 'just the one');
select is(public.coach_context() #> '{teams,0,plan}', 'null', 'without the plan, which is the admin''s');
select pg_temp.act_as(4);
select is(public.coach_context((select id from t)) -> 'teams', '[]', 'Diogo, who isn''t in any, gets nothing');
select pg_temp.act_as_owner();
update private.billing set launch_at = '2037-01-01';
delete from private.trials;
update public.teams set created_at = '2036-01-01' where id = (select id from t);
select pg_temp.act_as(3);
select is(public.coach_context() #>> '{teams,0,paused}', 'true', 'it knows when a team is paused');

select * from finish();
rollback;
