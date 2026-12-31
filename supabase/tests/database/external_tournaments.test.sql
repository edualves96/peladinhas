-- Torneios externos: what the Gestores write about tournaments played outside 5aside
-- (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(58);

-- On this computer there may be teams, tournaments, alerts and Gestores already. These tests start without any.
delete from private.manager_log;
delete from private.tournaments;
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from private.managers;
delete from auth.users;
delete from vault.secrets where name = 'notifications_url';

-- Ana runs a team. Bruno has only an account. Eva is a Gestor, and Fábio is the owner of the app.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 6) n;
insert into public.profiles (id, display_name, position, created_at)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio'])[n], 'mid', '2036-01-01'
  from generate_series(1, 6) n;
insert into private.managers (user_id, is_owner, added_at) values ('00000000-0000-0000-0000-000000000006', true, '2036-01-01'), ('00000000-0000-0000-0000-000000000005', false, '2036-01-01');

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
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as $$ select current_setting('test.now')::timestamptz $$;
create or replace function private.lisbon_today() returns date language sql stable set search_path = '' as $$ select private.lisbon_day(private.clock()) $$;
delete from private.external_tournaments;

create function pg_temp.save(name text, p_new boolean, p_name text, p_first date, p_last date default null, p_link text default null, p_info text default null, p_place text default 'Pavilhão, Leiria') returns void
  language sql as $$ select public.save_external_tournament(md5(name)::uuid, p_new, p_name, p_place, p_first, p_last, p_link, p_info) $$;
create function pg_temp.names() returns text language sql as $$ select string_agg(x ->> 'name', ', ' order by n) from jsonb_array_elements(public.external_tournaments()) with ordinality e (x, n) $$;
create function pg_temp.one(p_name text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.external_tournaments()) x where x ->> 'name' = p_name $$;
create function pg_temp.today(day text) returns void language sql as $$ select set_config('test.now', day || ' 12:00+00', true) $$;

select pg_temp.today('2037-02-01');
select pg_temp.act_as(1);
select public.create_team('Quintas FC', 'Leiria');

-- ---------- who may ----------

select is((select t.admin_id from public.teams t where t.name = 'Quintas FC'), pg_temp.uid(1), 'Ana is the admin of a team');
select throws_ok($$ select pg_temp.save('x', true, 'Taça da Ana', '2037-03-01') $$, '42501', 'not_manager', 'and that doesn''t let anyone write here');
select throws_ok($$ select public.remove_external_tournament(md5('a')::uuid) $$, '42501', 'not_manager', 'or take anything out');
select is(public.external_tournaments(), '[]', 'she sees the list, even when it''s empty');
select throws_ok($$ select * from private.external_tournaments $$, '42501', 'permission denied for table external_tournaments', 'and never the table itself');
select throws_ok($$ select private.write_external_log(pg_temp.uid(5), 'external_added', 'x') $$, '42501', 'permission denied for function write_external_log', 'nor writes in the record');
select pg_temp.visitor();
select throws_ok($$ select public.external_tournaments() $$, '42501', 'permission denied for function external_tournaments', 'a visitor doesn''t see the list');
select throws_ok($$ select pg_temp.save('x', true, 'Taça', '2037-03-01') $$, '42501', 'permission denied for function save_external_tournament', 'nor writes in it');
select throws_ok($$ select public.remove_external_tournament(md5('a')::uuid) $$, '42501', 'permission denied for function remove_external_tournament', 'nor takes anything out');

-- ---------- adding ----------

select pg_temp.act_as(5);
select lives_ok($$ select pg_temp.save('a', true, '  24 Horas de Futsal  ', '2037-03-06', '2037-03-07', ' https://www.exemplo.pt/24h?x=1 ', E' €100 por equipa\nAté 1 de março ', ' Pavilhão de Pousos, Leiria ') $$, 'a Gestor adds one, without being the owner');
select pg_temp.act_as(2);
select is(public.external_tournaments(), jsonb_build_array(jsonb_build_object('id', md5('a')::uuid, 'name', '24 Horas de Futsal', 'place', 'Pavilhão de Pousos, Leiria', 'first_day', '2037-03-06', 'last_day', '2037-03-07',
  'link', 'https://www.exemplo.pt/24h?x=1', 'info', E'€100 por equipa\nAté 1 de março')), 'everyone with an account sees it, and nothing about who wrote it');

select pg_temp.act_as(6);
select lives_ok($$ select pg_temp.save('b', true, 'Torneio da Páscoa', '2037-02-20') $$, 'the owner adds one with only a name, a place and a day');
select is(pg_temp.one('Torneio da Páscoa') - 'id', '{"name": "Torneio da Páscoa", "place": "Pavilhão, Leiria", "first_day": "2037-02-20", "last_day": "2037-02-20", "link": null, "info": ""}', 'it lasts that day, and the rest is empty');
select is(pg_temp.names(), 'Torneio da Páscoa, 24 Horas de Futsal', 'the soonest comes first');

-- ---------- sent twice ----------

select lives_ok($$ select pg_temp.save('b', true, 'Torneio da Páscoa', '2037-02-20') $$, 'sending the same one twice');
select is(jsonb_array_length(public.external_tournaments()), 2, 'counts once');
select lives_ok($$ select pg_temp.save('b', true, 'Taça da Páscoa', '2037-02-20') $$, 'and if something was corrected before sending it again');
select is(pg_temp.names(), 'Taça da Páscoa, 24 Horas de Futsal', 'the correction isn''t lost');

-- ---------- what's refused ----------

select throws_ok(format('select pg_temp.save(%L, true, %L, %L, null, %L)', 'x', 'Taça', '2037-03-01', l), '23514', null, 'not a link: ' || l)
  from unnest(array['javascript:alert(1)', 'ftp://exemplo.pt', 'exemplo.pt', 'https://', 'https://exemplo.pt/a b', E'java\nhttps://exemplo.pt', 'data:text/html,https://x.pt', 'https://' || repeat('a', 500)]) l;
select throws_ok($$ select pg_temp.save('x', true, ' ab ', '2037-03-01') $$, '23514', null, 'a name needs 3 letters');
select throws_ok(format('select pg_temp.save(%L, true, %L, %L)', 'x', repeat('a', 81), '2037-03-01'), '23514', null, 'and no more than 80');
select throws_ok($$ select pg_temp.save('x', true, 'Taça', '2037-03-01', null, null, null, ' ') $$, '23514', null, 'it needs a place');
select throws_ok(format('select pg_temp.save(%L, true, %L, %L, null, null, %L)', 'x', 'Taça', '2037-03-01', repeat('a', 501)), '23514', null, 'the information is short');
select throws_ok(format('select pg_temp.save(%L, true, %L, %L, %L)', 'x', 'Taça', f, l), 'P0001', 'bad_days', why)
  from (values (null, null, 'it needs a day'), ('2037-01-31', null, 'it can''t be over already'), ('2037-01-20', '2037-01-31', 'nor have ended yesterday'), ('2037-03-02', '2037-03-01', 'it can''t end before it begins'),
    ('2037-03-01', '2038-03-03', 'nor last more than a year'), ('2038-02-03', null, 'nor be more than a year away')) v (f, l, why);
select is(jsonb_array_length(public.external_tournaments()), 2, 'none of those got in');
select lives_ok($$ select pg_temp.save('c', true, 'Liga de Inverno', '2037-01-10', '2037-02-01', 'HTTP://exemplo.pt') $$, 'one that has begun, and ends today, can still be added');

-- ---------- changing ----------

select pg_temp.act_as(5);
select lives_ok($$ select pg_temp.save('c', false, 'Liga de Inverno', '2037-01-10', '2037-02-02', 'http://exemplo.pt') $$, 'another Gestor corrects it, although it has begun');
select is(pg_temp.one('Liga de Inverno') ->> 'last_day', '2037-02-02', 'and it''s corrected');
select lives_ok($$ select pg_temp.save('c', false, 'Liga de Inverno', '2037-01-10', '2037-02-02', 'http://exemplo.pt') $$, 'saving without changing anything');
select throws_ok($$ select pg_temp.save('nada', false, 'Taça', '2037-03-01') $$, 'P0001', 'external_not_found', 'one that was never there can''t be changed');

-- ---------- taking out ----------

select lives_ok($$ select public.remove_external_tournament(md5('b')::uuid) $$, 'a Gestor takes one out');
select is(pg_temp.names(), 'Liga de Inverno, 24 Horas de Futsal', 'and it''s gone');
select lives_ok($$ select public.remove_external_tournament(md5('b')::uuid) $$, 'twice is the same as once');
select throws_ok($$ select pg_temp.save('b', false, 'Taça da Páscoa', '2037-02-20') $$, 'P0001', 'external_not_found', 'a form that was open meanwhile doesn''t bring it back');

-- ---------- the record ----------

select is((select jsonb_agg(jsonb_build_array(x -> 'manager', x -> 'action', x -> 'tournament') order by x ->> 'manager', x ->> 'action', x ->> 'tournament') from jsonb_array_elements(public.manager_log()) x),
  '[["Eva", "external_added", "24 Horas de Futsal"], ["Eva", "external_changed", "Liga de Inverno"], ["Eva", "external_removed", "Taça da Páscoa"],
    ["Fábio", "external_added", "Liga de Inverno"], ["Fábio", "external_added", "Torneio da Páscoa"], ["Fábio", "external_changed", "Taça da Páscoa"]]', 'the Gestores see who did what, once each');
select is((select count(*)::integer from jsonb_array_elements(public.manager_log()) x where x -> 'tournament_id' <> 'null'), 0, 'without a link to a tournament of the app');

-- ---------- when they're over ----------

select pg_temp.act_as(2);
select pg_temp.today('2037-02-02');
select is(pg_temp.names(), 'Liga de Inverno, 24 Horas de Futsal', 'on its last day it still comes first');
select pg_temp.today('2037-02-03');
select is(pg_temp.names(), '24 Horas de Futsal, Liga de Inverno', 'the day after it stays, after the ones to come');
select pg_temp.act_as(5);
select lives_ok($$ select pg_temp.save('c', false, 'Liga de Inverno', '2037-01-10', '2037-02-02', null, 'Ganhou a Barreira') $$, 'one that''s over can still be corrected');
select is(pg_temp.one('Liga de Inverno') ->> 'info', 'Ganhou a Barreira', 'and it''s corrected');
select throws_ok($$ select pg_temp.save('c', false, 'Liga de Inverno', '2037-02-02', '2037-01-10') $$, 'P0001', 'bad_days', 'but it still can''t end before it begins');
select throws_ok($$ select pg_temp.save('d', true, 'Taça Antiga', '2037-02-02') $$, 'P0001', 'bad_days', 'and one that''s over can''t be added');
select pg_temp.today('2039-06-01');
select pg_temp.save('d', true, 'Taça de Verão', '2039-07-01');
select pg_temp.save('e', true, 'Taça de Junho', '2039-06-01', '2039-06-30');
select is(pg_temp.names(), 'Taça de Junho, Taça de Verão, 24 Horas de Futsal, Liga de Inverno', 'two years later nothing was forgotten, and the latest to end comes first');
select public.remove_external_tournament(md5('a')::uuid);
select is(pg_temp.names(), 'Taça de Junho, Taça de Verão, Liga de Inverno', 'until a Gestor takes one out');

-- ---------- how many ----------

select pg_temp.act_as_owner();
insert into private.external_tournaments (id, name, place, first_day, last_day, created_at) select gen_random_uuid(), 'Taça ' || n, 'Leiria', '2038-08-01', '2038-08-01', now() from generate_series(1, 600) n;
select pg_temp.act_as(2);
select is(jsonb_array_length(public.external_tournaments()), 500, 'the list has a limit, far from what anyone writes by hand');
select is(public.external_tournaments() -> 1 ->> 'name', 'Taça de Verão', 'and what it leaves out is never one to come');

select * from finish();
rollback;
