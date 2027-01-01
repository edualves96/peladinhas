-- The Coach in the Painel: what's kept of each conversation, who sees it, and the switch (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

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
update private.coach set state = 'everyone', month_limit = 8000000, daily_messages = 20;

-- Ana and Bruno write to The Coach. Diogo is a Gestor, and Eva the owner.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'p' || n || '@test.local' from generate_series(1, 5) n;
insert into public.profiles (id, display_name, position, created_at)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva'])[n], 'mid', '2036-01-01'
  from generate_series(1, 5) n;
insert into private.managers (user_id, is_owner, added_at) values ('00000000-0000-0000-0000-000000000005', true, '2036-01-01'), ('00000000-0000-0000-0000-000000000004', false, '2036-01-01');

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

/* One message and its answer, a minute after the one before. */
create function pg_temp.say(n int, p_chat int, p_question text, p_answer text default 'Uma resposta.', p_cost bigint default 800, p_result text default 'answered', p_card jsonb default null) returns uuid language plpgsql as $$
declare v jsonb;
begin
  perform set_config('test.now', (current_setting('test.now')::timestamptz + interval '1 minute')::text, true);
  v := public.start_coach_message(pg_temp.uid(n), 15000);
  perform public.finish_coach_message((v ->> 'id')::uuid, p_cost, md5(p_chat::text)::uuid, p_question, p_answer, p_card, p_result);
  return (v ->> 'id')::uuid;
end $$;
create function pg_temp.kept() returns int language sql security definer as $$ select count(*)::int from private.coach_messages $$;

-- ---------- nothing is kept from whoever wasn't told ----------

select pg_temp.act_as(1);
select lives_ok($$ select public.accept_coach(true) $$, 'an app from before still says yes the way it did');
select is(public.coach_status(), '{"on": true, "accepted": true, "knows_kept": false, "left": 20}', 'and works, but wasn''t told that it''s kept');
select pg_temp.server();
select pg_temp.say(1, 1, 'Como convido jogadores?');
select is(pg_temp.kept(), 0, 'so nothing she writes is kept');
create temp table old as select public.start_coach_message(pg_temp.uid(1), 15000) as v;
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, 900) from old $$, 'the function from before still settles a message');
select pg_temp.act_as_owner();
select is((select (spent, messages)::text from private.coach_months), '(1700,2)', 'and what it cost is counted either way');

-- ---------- and then it is ----------

select pg_temp.server();
create temp table asked as select public.start_coach_message(pg_temp.uid(1), 15000) as v;
select pg_temp.act_as(1);
select throws_ok($$ select public.accept_coach(false, true) $$, 'P0001', 'adults_only', 'being told doesn''t replace being 18');
select set_config('test.now', '2037-02-10 13:00+00', true);
select lives_ok($$ select public.accept_coach(true, true) $$, 'the new first screen tells her');
select is(public.coach_status() ->> 'knows_kept', 'true', 'and that''s remembered');
select pg_temp.server();
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, 0, null, 'Antes de saber', 'Resposta', null, 'answered') from asked $$, 'an answer that arrives after she was told');
select is(pg_temp.kept(), 0, 'to something she asked before, isn''t kept');
select pg_temp.act_as(1);
select set_config('test.now', '2037-02-10 14:00+00', true);
select public.accept_coach(true, true);
select public.accept_coach(true);
select pg_temp.act_as_owner();
select is((select array[accepted_at, knows_kept_at] from private.coach_people), array['2037-02-10 12:00+00', '2037-02-10 13:00+00']::timestamptz[], 'since when, whatever an older app says later');
select is(pg_temp.kept(), 0, 'what she wrote before stays out');
select pg_temp.server();
select pg_temp.say(1, 2, 'Quero marcar um jogo', 'Em que dia?');
select pg_temp.say(1, 2, 'Quinta às 21h', 'Aqui está.', 700, 'answered', '{"kind": "game", "team": "Quintas FC"}');
select is(pg_temp.kept(), 2, 'what she writes now is kept');
select pg_temp.act_as(2);
select public.accept_coach(true, true);
select pg_temp.server();
select pg_temp.say(2, 2, 'Uma pergunta feia', '', 300, 'refused');
select pg_temp.say(2, 3, 'Olá', '', 0, 'failed');
select set_config('test.now', '2037-02-10 15:00+00', true);
create temp table lost as select public.start_coach_message(pg_temp.uid(2), 15000) as v;
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, null, null, 'E agora?', null, null, 'failed') from lost $$, 'when nobody knows what it cost');
select pg_temp.act_as_owner();
select is((select (cost, result, answer, chat = id)::text from private.coach_messages where question = 'E agora?'), '(15000,failed,"",t)', 'it counts as all that was set aside');
select is((select (spent, messages)::text from private.coach_months), '(18500,6)', 'the month has all of it, without the message the AI never got');
select is((select messages from private.coach_days where user_id = pg_temp.uid(2)), 2::smallint, 'which went back to him');
select pg_temp.server();
select lives_ok($$ select pg_temp.say(1, 4, repeat('p', 900), repeat('r', 9000)) $$, 'something too long never stops the cost from being written');
select pg_temp.act_as_owner();
select is((select array[length(question), length(answer)] from private.coach_messages where chat = md5('4')::uuid), array[500, 8000], 'it''s cut instead');
select pg_temp.server();
select throws_ok($$ select public.finish_coach_message(gen_random_uuid(), -1) $$, '23514', 'bad_cost', 'a cost is still never negative');
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, 5, null, 'Outra vez') from lost $$, 'settling twice');
select is(pg_temp.kept(), 6, 'keeps it once');

-- ---------- who sees it ----------

select pg_temp.act_as(1);
select throws_ok($$ select public.manager_coach() $$, '42501', 'not_manager', 'only a Gestor sees the costs');
select throws_ok($$ select public.manager_coach_chats() $$, '42501', 'not_manager', 'or what''s written');
select throws_ok($$ select public.set_coach_state('off') $$, '42501', 'not_manager', 'or has the switch');
select throws_ok($$ select * from private.coach_messages $$, '42501', 'permission denied for table coach_messages', 'nobody reads the table');
select throws_ok($$ select public.finish_coach_message(gen_random_uuid(), 0) $$, '42501', 'permission denied for function finish_coach_message', 'or writes in it');
select throws_ok($$ select private.finish_coach_message(gen_random_uuid(), 0, null, 'x', 'x', null, null) $$, '42501', 'permission denied for function finish_coach_message', 'not even through the inner one');
select pg_temp.visitor();
select throws_ok($$ select public.manager_coach() $$, '42501', 'permission denied for function manager_coach', 'a visitor sees nothing');
select throws_ok($$ select public.manager_coach_chats() $$, '42501', 'permission denied for function manager_coach_chats', 'nothing at all');
select throws_ok($$ select public.set_coach_state('off') $$, '42501', 'permission denied for function set_coach_state', 'and switches nothing');
select throws_ok($$ select public.accept_coach(true, true) $$, '42501', 'permission denied for function accept_coach', 'and can''t say yes');
select pg_temp.server();
select throws_ok($$ select public.manager_coach_chats() $$, '42501', 'permission denied for function manager_coach_chats', 'the function writes, and doesn''t read');

-- ---------- the Painel ----------

select pg_temp.act_as(4);
select is(public.manager_coach(), '{"state": "everyone", "month_limit": 8000000, "daily_messages": 20, "month": "2037-02-01", "people": 2, "months": [{"month": "2037-02-01", "spent": 19300, "messages": 7}]}', 'a Gestor sees the switch and the costs');
create temp table seen as select public.manager_coach_chats() as v;
select is((select array_agg(c #>> '{messages,0,question}' order by n) from seen, jsonb_array_elements(v) with ordinality e (c, n)), array[repeat('p', 500), 'E agora?', 'Olá', 'Uma pergunta feia', 'Quero marcar um jogo'], 'the conversations, the latest first');
select is((select jsonb_array_length(v -> 4 -> 'messages') from seen), 2, 'each with everything that was said');
select is((select v #>> '{4,cost}' from seen), '1500', 'and what it cost');
select is((select (v #> '{4,messages,1}') - 'id' - 'at' from seen), '{"question": "Quinta às 21h", "answer": "Aqui está.", "card": {"kind": "game", "team": "Quintas FC"}, "result": "answered", "cost": 700}', 'with the card');
select is((select jsonb_array_length(v -> 3 -> 'messages') from seen), 1, 'two people with the same code aren''t the same conversation');
select ok((select v::text !~ 'Ana|Bruno|user_id|00000000-0000-0000-0000-0000000000|@' from seen), 'and nothing says who wrote');
select is(jsonb_array_length(public.manager_coach_chats((select (v #>> '{1,last_at}')::timestamptz from seen))), 3, 'the older ones come after');
select is(public.manager_coach_chats('2037-01-01'), '[]', 'until there are none');
select pg_temp.act_as_owner();
insert into private.coach_messages (id, user_id, chat, at, question, result, cost) select gen_random_uuid(), pg_temp.uid(1), gen_random_uuid(), '2037-02-01'::timestamptz + n * interval '1 minute', 'n' || n, 'failed', 0 from generate_series(1, 30) n;
select pg_temp.act_as(5);
select is(jsonb_array_length(public.manager_coach_chats()), 20, 'twenty at a time');
select is((select public.manager_coach_chats((v #>> '{19,last_at}')::timestamptz) #>> '{0,messages,0,question}' from (select public.manager_coach_chats() v) x), 'n15', 'without missing one in between');

-- ---------- the switch ----------

select pg_temp.server();
create temp table late as select public.start_coach_message(pg_temp.uid(1), 15000) as v;
select pg_temp.act_as(4);
select throws_ok($$ select public.set_coach_state('on') $$, '23514', 'bad_state', 'there are only three');
select throws_ok($$ select public.set_coach_state(null) $$, '23514', 'bad_state', 'and nothing isn''t one');
select lives_ok($$ select public.set_coach_state('off') $$, 'a Gestor switches it off');
select lives_ok($$ select public.set_coach_state('off') $$, 'twice is the same as once');
select is(public.manager_coach() ->> 'state', 'off', 'the Painel still shows it, or nobody could switch it on again');
select pg_temp.act_as(1);
select is(public.coach_status(), '{"on": false}', 'the button goes away from everyone');
select pg_temp.server();
select throws_ok($$ select public.start_coach_message(pg_temp.uid(1), 15000) $$, 'P0001', 'coach_off', 'an app that still shows it gets no answer');
select lives_ok($$ select public.finish_coach_message((v ->> 'id')::uuid, 1000, null, 'A meio') from late $$, 'an answer that was on its way');
select pg_temp.act_as_owner();
select is((select spent from private.coach_months), 20300::bigint, 'still has its cost written down');
select pg_temp.act_as(5);
select set_config('test.now', '2037-02-10 16:00+00', true);
select public.set_coach_state('gestores');
select is(public.coach_status() ->> 'on', 'true', 'for the Gestores only');
select set_config('test.now', '2037-02-10 17:00+00', true);
select public.set_coach_state('everyone');
select is((select jsonb_agg(jsonb_build_array(x -> 'manager', x -> 'action') order by n desc) from jsonb_array_elements(public.manager_log()) with ordinality e (x, n)), '[["Diogo", "coach_off"], ["Eva", "coach_gestores"], ["Eva", "coach_everyone"]]', 'the record says who did it, once each');

-- ---------- forgetting ----------

select pg_temp.act_as_owner();
delete from auth.users where id = pg_temp.uid(1);
select is((select count(*)::int from private.coach_messages where user_id = pg_temp.uid(1)), 0, 'what someone wrote goes away with their account');
select is((select spent from private.coach_months), 20300::bigint, 'and what it cost doesn''t');
delete from private.coach_messages;
insert into private.coach_messages (id, user_id, chat, at, question, result, cost)
  select gen_random_uuid(), pg_temp.uid(2), gen_random_uuid(), now() - x.ago, x.name, 'answered', 1 from (values ('new', interval '28 days'), ('old', interval '29 days 1 minute')) x (name, ago);
do $$ begin execute (select command from cron.job where jobname = 'clean-coach-messages'); end $$;
select is((select string_agg(question, ' ') from private.coach_messages), 'new', 'every night, the ones that would pass 30 days go away');
select is((select schedule from cron.job where jobname = 'clean-coach-messages'), '45 3 * * *', 'every one of them');

select * from finish();
rollback;
