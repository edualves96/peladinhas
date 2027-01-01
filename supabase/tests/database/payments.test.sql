-- The pitch money: who can record it, how it's split, who confirms, and who gets told (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(124);

-- On this computer there may be teams, alerts, devices and a sender already. These tests start without any.
delete from public.teams;
delete from public.notifications;
delete from private.push_subscriptions;
delete from vault.secrets where name = 'notifications_url';

-- Ana is admin, Bruno is captain, Carla, Diogo and Eva are members. Fábio is in another team.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@test.local' from generate_series(1, 6) n;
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

/* At 20:00 on that day. Games are booked from today on, so it's booked first and then moved. */
create function pg_temp.new_game(day int, team text default 'team') returns uuid language sql as
  $$ select public.create_event(pg_temp.id(team), 'game', (now() at time zone 'Europe/Lisbon')::date + day, '20:00', 60, 'Campo do Bairro', '', 4, 5000, 24, false) $$;
create function pg_temp.move(event uuid, day int) returns void language sql security definer as
  $$ update public.events set starts_at = pg_temp.at(day, '20:00'), ends_at = pg_temp.at(day, '21:00'), rsvp_deadline = pg_temp.at(day - 1, '20:00') where id = event $$;
/* Who shares the cost: '1 3+2 x4+1' is Ana, Carla with two guests, and a guest of Diogo's, who didn't play. */
create function pg_temp.people(list text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('user_id', pg_temp.uid(split_part(ltrim(x, 'x'), '+', 1)::int), 'plays', x not like 'x%', 'guests', coalesce(nullif(split_part(x, '+', 2), ''), '0')::int))
  from regexp_split_to_table(list, ' ') x $$;
create function pg_temp.record(game text, payer int, list text, cents int default 5000) returns uuid language sql as
  $$ select public.record_expense(pg_temp.id(game), pg_temp.uid(payer), cents, pg_temp.people(list)) $$;
/* How each part stands: "Ana=confirmed Carla=owed". */
create function pg_temp.standing(expense text) returns text language sql security definer as $$
  select string_agg(name || '=' || status, ' ' order by name) from public.expense_shares where expense_id = pg_temp.id(expense) $$;
create function pg_temp.share(expense text, n int) returns uuid language sql security definer as
  $$ select id from public.expense_shares where expense_id = pg_temp.id(expense) and user_id = pg_temp.uid(n) $$;
/* Who has an alert of this type about this expense: "Ana Bruno". */
create function pg_temp.told(expense text, kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  where n.expense_id = pg_temp.id(expense) and n.type = kind $$;
create function pg_temp.goes_out(expense text, kind text) returns timestamptz language sql security definer as $$
  select max(q.send_after) from public.notifications n join private.notification_queue q on q.notification_id = n.id
  where n.expense_id = pg_temp.id(expense) and n.type = kind $$;
/* Runs the job at that moment, then says who has the reminder. */
create function pg_temp.job(day int, clock time, expense text) returns text language plpgsql security definer as $$
begin
  perform pg_temp.time_is(day, clock);
  perform private.queue_expense_reminders();
  return pg_temp.told(expense, 'expense_reminder');
end $$;
create function pg_temp.claim_alerts() returns jsonb language sql security definer as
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
select pg_temp.keep('g' || n, pg_temp.new_game(n)) from generate_series(1, 9) n;
select pg_temp.keep('off', pg_temp.new_game(1));
select public.set_event_cancelled(pg_temp.id('off'), true);
select pg_temp.act_as(6);
select pg_temp.keep('other', public.create_team('Os Outros', 'Porto'));
select pg_temp.keep('foreign', pg_temp.new_game(1, 'other'));
select pg_temp.move(pg_temp.id('g' || n), n) from generate_series(1, 9) n;
select pg_temp.move(pg_temp.id(g), 1) from unnest(array['off', 'foreign']) g;

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('public', t, 'authenticated', array['SELECT'], t || ' is read-only for the app') from unnest(array['expenses', 'expense_shares']) t;
select table_privs_are('public', t, 'anon', array[]::text[], t || ' is closed to logged-out visitors') from unnest(array['expenses', 'expense_shares']) t;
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

-- ---------- who can record, and when ----------
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.record('g1', 3, '1 2 3') $$, 'P0001', 'game_not_started', 'a game that hasn''t started can''t be paid for yet');
select pg_temp.time_is(1, '20:30');
select throws_ok($$ select pg_temp.record('off', 3, '1 2 3') $$, 'P0001', 'game_cancelled', 'nor one that was cancelled');
select throws_ok($$ select pg_temp.record('g1', 4, '1 2 3 4') $$, '42501', 'not_staff', 'a member can''t say that someone else paid');
select throws_ok($$ select pg_temp.record('foreign', 3, '1 3') $$, 'P0001', 'game_not_found', 'nor record a game of another team');
select throws_ok($$ select public.record_expense(gen_random_uuid(), pg_temp.uid(3), 5000, pg_temp.people('1 3')) $$, 'P0001', 'game_not_found', 'a game that doesn''t exist gets the same reply');
select pg_temp.act_as(6);
select throws_ok($$ select pg_temp.record('g1', 6, '1 6') $$, 'P0001', 'game_not_found', 'someone from outside can''t record anything');
select pg_temp.act_as(3);
select lives_ok($$ select pg_temp.keep('first', pg_temp.record('g1', 3, '1 2 3 4+1')) $$, 'a member can say they paid');
select results_eq($$ select total_cents, paid_by, payer_name, created_by, created_at from public.expenses where id = pg_temp.id('first') $$,
  $$ values (5000, pg_temp.uid(3), 'Carla', pg_temp.uid(3), pg_temp.at(1, '20:30')) $$, 'and it''s written down');
select throws_ok($$ select pg_temp.record('g1', 3, '1 2 3') $$, 'P0001', 'already_recorded', 'the same game can''t be charged twice');
select pg_temp.time_is(2, '20:30');
select pg_temp.act_as(2);
select lives_ok($$ select pg_temp.keep('second', pg_temp.record('g2', 4, '1 2 4')) $$, 'the captain can record it for someone else');
select throws_ok($$ select pg_temp.record('g3', 4, '1 2 4') $$, 'P0001', 'game_not_started', 'but not before the game either');
select pg_temp.time_is(3, '20:30');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.record('g3', 6, '1 2 3') $$, 'P0001', 'not_member', 'not for someone who isn''t in the team');
select lives_ok($$ select pg_temp.keep('third', pg_temp.record('g3', 2, '1 3 4')) $$, 'and the admin too, even for someone who didn''t play');
select is(pg_temp.standing('third'), 'Ana=owed Carla=owed Diogo=owed', 'who then has no part of their own');

-- ---------- the split ----------
select results_eq($$ select name, plays, guests::int, amount_cents, status from public.expense_shares where expense_id = pg_temp.id('first') order by name $$,
  $$ values ('Ana', true, 0, 1000, 'owed'), ('Bruno', true, 0, 1000, 'owed'), ('Carla', true, 0, 1000, 'confirmed'), ('Diogo', true, 1, 2000, 'owed') $$,
  'everyone pays the same, Diogo pays for his guest, and Carla''s own part is settled');
select pg_temp.time_is(4, '20:30');
select pg_temp.keep('twelve', pg_temp.record('g4', 1, '1+3 2+2 3 4+1 x5+2'));
select is((select sum(amount_cents)::int from public.expense_shares where expense_id = pg_temp.id('twelve')), 5000, '€50 between 12 adds up to €50, to the cent');
select is((select count(*)::int from public.expense_shares where expense_id = pg_temp.id('twelve') and amount_cents not between (plays::int + guests) * 5000 / 12 and (plays::int + guests) * 5000 / 12 + 1), 0, 'and nobody is off by more than a cent');
select results_eq($$ select plays, guests::int from public.expense_shares where id = pg_temp.share('twelve', 5) $$, $$ values (false, 2) $$, 'someone who only sent guests pays for them');
select is((select count(*)::int from (
    select total, heads, (select sum(total * n / heads - total * (n - 1) / heads) from generate_series(1, heads) n) as s from unnest(array[1000, 4999, 5000, 5555, 100000]) total, generate_series(1, 30) heads) x
  where s <> total), 0, 'the same sum works for other prices and numbers of players');
select pg_temp.time_is(5, '20:30');
select throws_ok($$ select pg_temp.record('g5', 1, '1') $$, 'P0001', 'nobody_to_split', 'there has to be someone to split it with');
select throws_ok($$ select pg_temp.record('g5', 1, '1 2 2') $$, '23514', 'bad_expense', 'nobody is in it twice');
select throws_ok($$ select pg_temp.record('g5', 1, '1 2 x3') $$, '23514', null, 'nor without playing or bringing someone');
select throws_ok($$ select pg_temp.record('g5', 1, '1 2+21') $$, '23514', null, '21 guests are too many');
select throws_ok($$ select pg_temp.record('g5', 1, '1 2 3+-1') $$, '23514', null, 'and there''s no such thing as minus one');
select throws_ok($$ select pg_temp.record('g5', 1, '1 2 6') $$, 'P0001', 'not_member', 'a stranger can''t be charged');
select throws_ok(format('select pg_temp.record(''g5'', 1, ''1 2'', %s)', c), '23514', null, 'not a price: ' || c) from unnest(array['0', '-5', '1', '100001', 'null']) c;
select throws_ok(format('select public.record_expense(pg_temp.id(''g5''), pg_temp.uid(1), 5000, %L)', p), '23514', 'bad_expense', 'not a list of people: ' || coalesce(p, 'nothing')) from unnest(array[null, '{}', '[]']) p;

-- ---------- reading ----------
select pg_temp.act_as(5);
select is((select count(*)::int from public.expenses), 4, 'the whole team sees what was paid');
select is((select count(*)::int from public.expense_shares where expense_id = pg_temp.id('first') and status = 'owed'), 3, 'and who still owes, even in games they weren''t in');
select throws_ok($$ insert into public.expense_shares (expense_id, team_id, user_id, name, plays, guests, amount_cents, changed_at) values (pg_temp.id('first'), pg_temp.id('team'), pg_temp.uid(5), 'Eva', true, 0, 1, now()) $$, '42501', null, 'nobody writes in it directly');
select pg_temp.act_as(6);
select is((select count(*)::int from public.expenses) + (select count(*)::int from public.expense_shares), 0, 'another team sees nothing');
select throws_ok($$ select public.claim_share(pg_temp.id('first'), true) $$, 'P0001', 'expense_not_found', 'nor can they say they paid');
select throws_ok($$ select public.settle_share(pg_temp.share('first', 1), 'received') $$, 'P0001', 'expense_not_found', 'or confirm');
select throws_ok($$ select public.remind_expense(pg_temp.id('first')) $$, 'P0001', 'expense_not_found', 'or remind');
select throws_ok($$ select public.delete_expense(pg_temp.id('first')) $$, 'P0001', 'expense_not_found', 'or delete');

-- ---------- "Já paguei", and the payer's answer ----------
select pg_temp.act_as(1);
select is(public.claim_share(pg_temp.id('first'), true), 'claimed_paid', 'Ana says she paid');
select is(pg_temp.standing('first'), 'Ana=claimed_paid Bruno=owed Carla=confirmed Diogo=owed', 'which changes only her part');
select is(public.claim_share(pg_temp.id('first'), false), 'owed', 'she can take it back');
select is(public.claim_share(pg_temp.id('first'), true, 600), 'owed', 'an older tap that arrives late doesn''t replace a newer one');
select is(public.claim_share(pg_temp.id('first'), true, -9999), 'claimed_paid', 'a tap can''t come from the future: it counts from now');
select pg_temp.act_as(5);
select throws_ok($$ select public.claim_share(pg_temp.id('first'), true) $$, 'P0001', 'expense_not_found', 'someone with no part in it has nothing to pay');
select throws_ok($$ select public.settle_share(pg_temp.share('first', 1), 'received') $$, '42501', 'not_payer', 'nor can they confirm someone else''s');
select pg_temp.act_as(1);
select throws_ok($$ select public.settle_share(pg_temp.share('second', 2), 'nonsense') $$, '23514', 'bad_action', 'only what''s expected');
select throws_ok($$ select public.settle_share(pg_temp.share('second', 1), 'received') $$, '42501', 'not_payer', 'not even the admin confirms their own part');
select pg_temp.act_as(2);
select throws_ok($$ select public.settle_share(pg_temp.share('first', 1), 'received') $$, '42501', 'not_payer', 'the captain doesn''t confirm money that isn''t theirs');
select throws_ok($$ select public.settle_share(pg_temp.share('first', 2), 'received') $$, '42501', 'not_payer', 'least of all their own part');
select pg_temp.act_as(3);
select is(public.settle_share(pg_temp.share('first', 1), 'received'), 'confirmed', 'Carla, who paid, confirms');
select is(public.settle_share(pg_temp.share('first', 1), 'not_received'), 'confirmed', 'refusing one that''s confirmed does nothing');
select is(public.settle_share(pg_temp.share('first', 1), 'undo'), 'claimed_paid', 'a mistake can be undone, and it goes back to how it was');
select is(public.settle_share(pg_temp.share('first', 4), 'received'), 'confirmed', 'she can also mark someone who paid in cash and never opened the app');
select is(public.settle_share(pg_temp.share('first', 4), 'undo'), 'owed', 'and undo that too');
select throws_ok($$ select public.settle_share(pg_temp.share('first', 3), 'undo') $$, '23514', 'bad_action', 'her own part is always settled');
select is(public.claim_share(pg_temp.id('first'), false), 'confirmed', 'and saying she didn''t pay changes nothing');
select pg_temp.time_is(5, '21:00');
select is(public.settle_share(pg_temp.share('first', 1), 'not_received'), 'owed', 'the money didn''t arrive after all');
select pg_temp.act_as(1);
select is(public.claim_share(pg_temp.id('first'), true, 900), 'owed', 'a "Já paguei" tapped before that, and stuck without signal, doesn''t bring it back');
select pg_temp.time_is(5, '21:05');
select is(public.claim_share(pg_temp.id('first'), true, 60), 'claimed_paid', 'one tapped after it does');
select is(public.settle_share(pg_temp.share('first', 2), 'received'), 'confirmed', 'the admin can confirm for whoever paid');
select pg_temp.act_as(2);
select is(public.claim_share(pg_temp.id('first'), false), 'confirmed', 'and a late tap never undoes a confirmed payment');

-- ---------- who gets told ----------
reset role;
select is(pg_temp.told('first', 'expense_created'), 'Ana Bruno Diogo', 'everyone who owes hears about it, not who recorded it');
select results_eq($$ select payload ->> 'payer', (payload ->> 'amount_cents')::int, (payload ->> 'plays')::boolean, (payload ->> 'guests')::int, payload ->> 'team', (payload ->> 'starts_at')::timestamptz, event_id
    from public.notifications where expense_id = pg_temp.id('first') and user_id = pg_temp.uid(4) $$,
  $$ values ('Carla', 2000, true, 1, 'Quintas FC', pg_temp.at(1, '20:00'), null::uuid) $$, 'with who paid, how much they owe, and for whom');
select is(pg_temp.goes_out('first', 'expense_created'), pg_temp.at(1, '20:30'), 'right away in the daytime');
select is(pg_temp.told('second', 'expense_created'), 'Ana Diogo', 'when the captain records it, whoever paid hears it too, and the captain doesn''t');
select results_eq($$ select (payload ->> 'total_cents')::int, payload ? 'amount_cents' from public.notifications where expense_id = pg_temp.id('second') and user_id = pg_temp.uid(4) $$, $$ values (5000, false) $$, 'who paid gets the total, and no debt');
select pg_temp.time_is(6, '23:30');
select pg_temp.act_as(4);
select pg_temp.keep('night', pg_temp.record('g6', 4, '1 2 4'));
select is(pg_temp.goes_out('night', 'expense_created'), pg_temp.at(7, '09:00'), 'at night it waits for 09:00');

-- ---------- the reminder, 3 days later ----------
reset role;
select is(pg_temp.job(4, '20:00', 'first'), '', 'nothing before the 3 days');
select is(pg_temp.job(4, '20:30', 'first'), 'Diogo', 'at 3 days, only who still owes: not who says they paid, nor who did');
select is(pg_temp.job(4, '20:35', 'first'), 'Diogo', 'and only once');
select is((select count(*)::int from public.notifications where type = 'expense_reminder' and expense_id = pg_temp.id('first')), 1, 'one each');
select is(pg_temp.job(5, '20:29', 'first'), 'Diogo', 'not again the next day');
select is((select count(*)::int from public.notifications where type = 'expense_reminder' and expense_id = pg_temp.id('first')), 1, 'still one');
delete from public.notifications where type = 'expense_reminder';
select is(pg_temp.job(30, '12:00', 'first'), '', 'nor weeks later, once the old alerts have been cleaned up');
select is(pg_temp.job(9, '23:30', 'night'), '', 'one that falls due at night');
select is(pg_temp.job(10, '08:55', 'night'), '', 'waits');
select is(pg_temp.job(10, '09:00', 'night'), 'Ana Bruno', 'for 09:00');

-- ---------- "Lembrar" ----------
select pg_temp.time_is(7, '12:00');
select pg_temp.act_as(5);
select throws_ok($$ select public.remind_expense(pg_temp.id('third')) $$, '42501', 'not_payer', 'a member can''t remind for someone else''s money');
select pg_temp.act_as(2);
select results_eq($$ select * from public.remind_expense(pg_temp.id('third')) $$, $$ values (3, 3, pg_temp.at(7, '12:00')) $$, 'whoever paid can, and hears how many have no notifications on');
select is(pg_temp.told('third', 'expense_reminder_manual'), 'Ana Carla Diogo', 'it goes to who owes');
select pg_temp.act_as(1);
select throws_ok($$ select public.remind_expense(pg_temp.id('third')) $$, 'P0001', 'reminded_recently', 'once every 12 hours, whoever asks');
select pg_temp.time_is(8, '00:00');
select results_eq($$ select people, sends_at from public.remind_expense(pg_temp.id('third')) $$, $$ values (2, pg_temp.at(8, '09:00')) $$, 'the admin can too, without reminding herself. At night it waits for 09:00');
select pg_temp.act_as(2);
select results_eq($$ select people from public.remind_expense(pg_temp.id('second')) $$, $$ values (1) $$, 'and so can the captain, who owes in this one');
select pg_temp.act_as(4);
select public.settle_share(pg_temp.share('second', n), 'received') from unnest(array[1, 2]) n;
select pg_temp.time_is(9, '12:00');
select throws_ok($$ select public.remind_expense(pg_temp.id('second')) $$, 'P0001', 'nobody_owes', 'with everything paid there''s nobody to remind');

-- ---------- sending ----------
reset role;
select pg_temp.clear();
select pg_temp.time_is(7, '20:30');
select pg_temp.act_as(3);
select public.save_push_device('https://fcm.googleapis.com/fcm/send/carla', repeat('B', 87), repeat('a', 22));
select pg_temp.act_as(5);
select public.save_push_device('https://fcm.googleapis.com/fcm/send/eva', repeat('B', 87), repeat('a', 22));
select pg_temp.act_as(2);
select pg_temp.keep('send', pg_temp.record('g7', 5, '1 2 3 4 5'));
select pg_temp.act_as(4);
select public.claim_share(pg_temp.id('send'), true);
reset role;
create temp table claimed as select x from jsonb_array_elements(pg_temp.claim_alerts()) x;
select results_eq($$ select p.display_name, x ->> 'type', (x ->> 'expense_id')::uuid, x ->> 'event_id', x ->> 'poll_id', x ->> 'email' from claimed join public.notifications n on n.id = (x ->> 'id')::uuid join public.profiles p on p.id = n.user_id order by 1 $$,
  $$ values ('Carla', 'expense_created', pg_temp.id('send'), null::text, null::text, null::text), ('Eva', 'expense_created', pg_temp.id('send'), null, null, null) $$, 'who has notifications on gets it, whoever paid included');
select is(pg_temp.told('send', 'expense_created'), 'Ana Carla Eva', 'the others have it in the bell, except who says they''ve paid already');
select is((select string_agg(distinct q.outcome, ' ') from private.notification_queue q join public.notifications n on n.id = q.notification_id where n.user_id = pg_temp.uid(1)), 'inbox', 'and never get an email');
select is(pg_temp.job(10, '20:30', 'send'), 'Ana Bruno Carla', 'a reminder is about to go out');
select pg_temp.act_as(3);
select public.claim_share(pg_temp.id('send'), true);
reset role;
select is(pg_temp.claim_alerts(), '[]'::jsonb, 'but not to who has just paid');
select is(pg_temp.told('send', 'expense_reminder'), 'Ana Bruno', 'and it goes from their bell too');

-- ---------- the bell ----------
select pg_temp.act_as(1);
select public.read_expense_notifications(pg_temp.id('first'));
select is((select count(*)::int from public.notifications where read_at is null), 3, 'opening one leaves the alerts about others');
select public.read_expense_notifications(pg_temp.id('send'));
select results_eq($$ select distinct expense_id from public.notifications where read_at is null $$, $$ values (pg_temp.id('night')) $$, 'and marks its own as read');
reset role;
select isnt((select count(*)::int from public.notifications where read_at is null), 0, 'only mine');

-- ---------- leaving ----------
select pg_temp.time_is(8, '20:30');
select pg_temp.act_as(4);
select pg_temp.keep('leave', pg_temp.record('g8', 4, '1 3 4'));
select pg_temp.act_as(3);
select public.leave_team(pg_temp.id('team'));
select throws_ok($$ select public.claim_share(pg_temp.id('leave'), true) $$, 'P0001', 'expense_not_found', 'someone who left can''t open it any more');
select pg_temp.act_as(1);
select is(pg_temp.standing('leave'), 'Ana=owed Carla=owed Diogo=confirmed', 'but still owes, by name');
select pg_temp.act_as(4);
select results_eq($$ select people from public.remind_expense(pg_temp.id('leave')) $$, $$ values (1) $$, 'and isn''t reminded');
select is(public.settle_share(pg_temp.share('leave', 3), 'received'), 'confirmed', 'their payment can still be confirmed');
select public.leave_team(pg_temp.id('team'));
select pg_temp.act_as(1);
select is((select payer_name from public.expenses where id = pg_temp.id('leave')), 'Diogo', 'when whoever paid leaves, their name stays');
select is(public.claim_share(pg_temp.id('leave'), true), 'claimed_paid', 'people can still say they paid them back');
select is(public.settle_share(pg_temp.share('leave', 1), 'received'), 'confirmed', 'and the admin confirms');
select pg_temp.time_is(9, '20:30');
select throws_ok($$ select pg_temp.record('g9', 4, '1 2') $$, 'P0001', 'not_member', 'someone who left can''t be the one who paid');
reset role;
insert into public.rsvps (event_id, user_id, team_id, status, answered_at) values (pg_temp.id('g9'), pg_temp.uid(3), pg_temp.id('team'), 'going', now());
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.keep('gone', pg_temp.record('g9', 1, '1 2 3')) $$, 'but someone who played and then left can still owe');
reset role;
select is(pg_temp.told('gone', 'expense_created'), 'Bruno', 'without being told');
delete from auth.users where id = pg_temp.uid(3);
select results_eq($$ select user_id, name, status from public.expense_shares where expense_id = pg_temp.id('gone') and amount_cents > 0 and user_id is null $$, $$ values (null::uuid, 'Carla', 'owed') $$, 'an account that is deleted leaves the debt behind');
select is((select paid_by from public.expenses where id = pg_temp.id('first')), null, 'and what it had paid');
select is((select sum(amount_cents)::int from public.expense_shares where expense_id = pg_temp.id('gone')), 5000, 'so the total still adds up');

-- ---------- a mistake ----------
select pg_temp.act_as(5);
select throws_ok($$ select public.delete_expense(pg_temp.id('gone')) $$, '42501', 'not_payer', 'a member can''t delete someone else''s');
select lives_ok($$ select public.delete_expense(pg_temp.id('send')) $$, 'whoever paid can');
select pg_temp.act_as(2);
select lives_ok($$ select public.delete_expense(pg_temp.id('gone')) $$, 'and so can the captain');
reset role;
select is((select count(*)::int from public.expense_shares where expense_id in (pg_temp.id('send'), pg_temp.id('gone'))) + (select count(*)::int from public.notifications where expense_id in (pg_temp.id('send'), pg_temp.id('gone'))), 0, 'the parts and the alerts go with it');
select pg_temp.act_as(2);
select lives_ok($$ select pg_temp.record('g9', 2, '1 2') $$, 'and the game can be recorded again');
reset role;
delete from public.teams where id = pg_temp.id('team');
select is((select count(*)::int from public.expenses) + (select count(*)::int from public.expense_shares), 0, 'deleting a team deletes its payments');

select * from finish();
rollback;
