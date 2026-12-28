-- The sides: who can make them, what each person sees, and who is told when something changes (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(94);

-- On this computer there may be teams, players, alerts, devices and a sender already. These tests start without any.
delete from public.teams;
delete from public.player_locations;
delete from public.notifications;
delete from private.push_subscriptions;
delete from vault.secrets where name = 'notifications_url';

-- Ana is admin, Bruno is captain, Carla, Diogo and Eva are members. Fábio has another team. The rest have none.
create function pg_temp.names() returns text[] language sql immutable as
  $$ select array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo', 'Iris', 'João', 'Nuno', 'Olga', 'Paulo', 'Quim', 'Rita', 'Sara', 'Tito', 'Vera'] $$;
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@test.local' from generate_series(1, 18) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, (pg_temp.names())[n], case when n = 12 then 'gk' else 'mid' end from generate_series(1, 18) n;

create function pg_temp.uid(n int) returns uuid language sql as
  $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.uid(name text) returns uuid language sql as $$ select pg_temp.uid(array_position(pg_temp.names(), name)) $$;
create function pg_temp.act_as(name text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(name), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
-- Winter days, when Portugal and UTC have the same time. Day 0 is the first Monday at least two weeks ahead
-- that falls from November to February: a fixed date would pass one day, and these games can't be in the past.
create function pg_temp.day0() returns date language sql stable as $$
  select min(d)::date from generate_series(now()::date + 14, now()::date + 300, interval '1 day') d
  where extract(isodow from d) = 1 and extract(month from d) in (11, 12, 1, 2) $$;
create function pg_temp.at(day int, clock time) returns timestamptz language sql stable as
  $$ select (pg_temp.day0() + day + clock) at time zone 'Europe/Lisbon' $$;
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(day int, clock time) returns void language sql as
  $$ select set_config('test.now', pg_temp.at(day, clock)::text, true) $$;

/* At 20:00 on that day, for at least 4 people. Games are booked from today on, so it's booked first and then moved. */
create function pg_temp.new_game(day int, team text default 'team', pitch text default 'Campo do Bairro') returns uuid language sql as
  $$ select public.create_event(pg_temp.id(team), 'game', (now() at time zone 'Europe/Lisbon')::date + day, '20:00', 60, pitch, 'Rua A', 4, 5000, 24, false) $$;
create function pg_temp.move(event uuid, day int) returns void language sql security definer as
  $$ update public.events set starts_at = pg_temp.at(day, '20:00'), ends_at = pg_temp.at(day, '21:00'), rsvp_deadline = pg_temp.at(day - 1, '20:00') where id = event $$;
/* Someone says roughly where they live and switches "Aberto para jogo" on. 0.01 is about 1 km. */
create function pg_temp.opens(who text, lat numeric, max_km int default 10, days int[] default '{0,1,2,3,4,5,6}') returns void language plpgsql as $$
begin
  perform pg_temp.act_as(who);
  perform public.save_match_area('Alvalade, Lisboa', lat, -9.15);
  perform public.save_match_settings(true, max_km, days, true);
end $$;
create function pg_temp.invite(game text, variadic who text[]) returns int language sql as
  $$ select public.invite_players(pg_temp.id(game), array(select pg_temp.uid(w) from unnest(who) w)) $$;
create function pg_temp.answer(game text, yes boolean) returns text language sql as $$ select public.answer_player_invite(pg_temp.id(game), yes) $$;
/* Who has an alert of this type about this game: "Ana Bruno". */
create function pg_temp.told(game text, kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  where n.event_id = pg_temp.id(game) and n.type = kind $$;
create function pg_temp.goes_out(game text, kind text) returns timestamptz language sql security definer as $$
  select max(q.send_after) from public.notifications n join private.notification_queue q on q.notification_id = n.id
  where n.event_id = pg_temp.id(game) and n.type = kind $$;
create function pg_temp.claim_alerts() returns jsonb language sql security definer as
  $$ select private.claim_notifications(private.secret('notifications_key')) -> 'items' $$;
create function pg_temp.sent() returns void language sql security definer as
  $$ update private.notification_queue set done_at = private.clock(), outcome = 'inbox' where done_at is null $$;
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.says(who text, game text, status text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(who);
  perform public.set_rsvp(pg_temp.id(game), status);
end $$;
/* Someone's id in the game, or the id of the guest with that name. */
create function pg_temp.pid(game text, who text) returns uuid language sql security definer as
  $$ select coalesce((select id from public.event_guests where event_id = pg_temp.id(game) and name = who and user_id is null), pg_temp.uid(who)) $$;
/* The captain or admin confirms: 'Ana Carla' against 'Bruno Diogo'. */
create function pg_temp.sides(who text, game text, bibs text, no_bibs text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(who);
  perform public.set_sides(pg_temp.id(game), array(select pg_temp.pid(game, w) from regexp_split_to_table(nullif(bibs, ''), ' ') w),
    array(select pg_temp.pid(game, w) from regexp_split_to_table(nullif(no_bibs, ''), ' ') w));
end $$;
/* How it stands: "Ana+ Bruno- Eva? (Diogo-)". + is Coletes, - is Sem coletes, ? has no side, and in brackets isn't going any more. */
create function pg_temp.lineup(game text) returns text language sql security definer as $$
  select coalesce(string_agg(case when going then x else '(' || x || ')' end, ' ' order by name), '')
  from (select name, going, name || case side when 'bibs' then '+' when 'no_bibs' then '-' else '?' end as x from private.event_lineup(pg_temp.id(game))) l $$;
/* Which side each person was told about, and whether as a change: "Ana+ Bruno-!". Only what hasn't gone out yet, or everything. */
create function pg_temp.told_side(game text, waiting boolean default true) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name || case n.payload ->> 'side' when 'bibs' then '+' else '-' end || case when (n.payload ->> 'changed')::boolean then '!' else '' end, ' ' order by p.display_name, n.created_at), '')
  from public.notifications n join public.profiles p on p.id = n.user_id join private.notification_queue q on q.notification_id = n.id
  where n.event_id = pg_temp.id(game) and n.type = 'sides_confirmed' and (not waiting or q.done_at is null) $$;
/* What the captain was told and hasn't gone out yet: "Bruno: Diogo left, Eva has no side". */
create function pg_temp.outdated(game text, waiting boolean default true) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name || ':' || case when n.payload -> 'gone' <> '[]' then ' ' || (select string_agg(g, ' ') from jsonb_array_elements_text(n.payload -> 'gone') g) || ' left' else '' end
    || case when n.payload -> 'no_side' <> '[]' then ' ' || (select string_agg(g, ' ') from jsonb_array_elements_text(n.payload -> 'no_side') g) || ' new' else '' end, ' / ' order by n.created_at), '')
  from public.notifications n join public.profiles p on p.id = n.user_id join private.notification_queue q on q.notification_id = n.id
  where n.event_id = pg_temp.id(game) and n.type = 'sides_outdated' and (not waiting or q.done_at is null) $$;
create function pg_temp.late(game text, kind text) returns timestamptz language sql security definer as $$
  select max(q.expires_at) from public.notifications n join private.notification_queue q on q.notification_id = n.id
  where n.event_id = pg_temp.id(game) and n.type = kind $$;
create function pg_temp.guest(game text, who text) returns uuid language sql security definer as
  $$ select id from public.event_guests where event_id = pg_temp.id(game) and (name = who or user_id = pg_temp.uid(who)) $$;
create function pg_temp.kept() returns int language sql security definer as $$ select count(*)::int from public.event_sides $$;
/* Ana, Bruno, Carla and Diogo are going. */
create function pg_temp.four(game text) returns void language sql as
  $$ select pg_temp.says(w, game, 'going') from unnest(array['Ana', 'Bruno', 'Carla', 'Diogo']) w $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as('Ana');
select pg_temp.keep('team', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(who), public.join_team(current_setting('test.code')) from unnest(array['Bruno', 'Carla', 'Diogo', 'Eva']) who;
select pg_temp.act_as('Ana');
select public.set_captain(pg_temp.id('team'), pg_temp.uid('Bruno'));
select pg_temp.keep('g' || n, pg_temp.new_game(n)) from generate_series(1, 9) n;
select pg_temp.keep('t1', public.create_event(pg_temp.id('team'), 'training', (now() at time zone 'Europe/Lisbon')::date + 3, '20:00', 60, 'Campo do Bairro', 'Rua A', 4, 0, 24, false));
select pg_temp.act_as('Bruno');
select public.set_rating(pg_temp.id('team'), pg_temp.uid(who), score) from (values ('Ana', 3), ('Bruno', 9), ('Carla', 7), ('Diogo', 5)) s (who, score);
select pg_temp.act_as('Fábio');
select pg_temp.keep('other', public.create_team('Os Outros', 'Porto'));
select pg_temp.move(pg_temp.id('g' || n), n) from generate_series(1, 9) n;
select pg_temp.move(pg_temp.id('t1'), 3);
select pg_temp.clear();

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('public', 'event_sides', 'authenticated', array['SELECT'], 'the sides are read-only for the app');
select table_privs_are('public', 'event_sides', 'anon', array[]::text[], 'and closed to logged-out visitors');
select columns_are('public', 'event_sides', array['id', 'event_id', 'team_id', 'side', 'user_id', 'guest_id', 'guest_name', 'confirmed_at'], 'no score, total or order is kept beside a side');
select is((select count(*)::int from pg_class where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind = 'r' and not relrowsecurity), 0, 'every table checks who is reading');
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
       and p.proname <> all (array['tournament_page', 'tournament_invite', 'accept_tournament_invite']) $$, 'logged-out visitors can''t call any function, besides the tournaments'' public ones');
select is_empty(
  $$ select f from unnest(array['private.event_lineup(uuid)', 'private.check_sides(uuid,boolean)']) f where has_function_privilege('authenticated', f, 'execute') $$, 'the app can''t call the helpers');

-- ---------- who can make the sides ----------
select pg_temp.four('g2');
select pg_temp.act_as('Carla');
select pg_temp.keep('to', public.add_guest(pg_temp.id('g2'), 'Tó'));
select is(pg_temp.outdated('g2'), '', 'before the sides are made, people come and go without a word');
select throws_ok($$ select pg_temp.sides('Carla', 'g2', 'Ana', 'Bruno') $$, '42501', 'not_staff', 'a member can''t make the sides');
select throws_ok($$ select pg_temp.sides('Fábio', 'g2', 'Ana', 'Bruno') $$, '42501', 'not_staff', 'nor another team''s admin');
select throws_ok($$ select pg_temp.sides('Bruno', 'g2', 'Ana Bruno', 'Bruno Carla') $$, '23514', 'bad_sides', 'nobody plays on both sides');
select throws_ok($$ select pg_temp.sides('Bruno', 'g2', 'Ana Bruno Carla Diogo', '') $$, 'P0001', 'side_empty', 'both sides need someone');
select throws_ok($$ select pg_temp.sides('Bruno', 'g2', 'Ana Bruno Carla Diogo', 'Eva') $$, 'P0001', 'side_empty', 'someone who said "Vou"');
select pg_temp.act_as('Bruno');
select throws_ok($$ select public.set_sides(pg_temp.id('g2'), null, null) $$, 'P0001', 'side_empty', 'nothing at all isn''t two sides');
select throws_ok($$ select public.set_sides(gen_random_uuid(), array[pg_temp.uid('Ana')], array[pg_temp.uid('Bruno')]) $$, 'P0001', 'game_not_found', 'the game has to exist');
select throws_ok($$ insert into public.event_sides (event_id, team_id, side, user_id, confirmed_at) values (pg_temp.id('g2'), pg_temp.id('team'), 'bibs', pg_temp.uid('Ana'), now()) $$, '42501', null, 'there''s no way around the function');
select is(pg_temp.kept(), 0, 'and none of that kept anything');
select is(pg_temp.told_side('g2'), '', 'or told anyone');

-- A found player too: invited by Ana, to a game still short of people.
select pg_temp.says('Diogo', 'g2', 'maybe');
select pg_temp.act_as('Carla');
select public.remove_guest(pg_temp.id('to'));
select pg_temp.opens('Nuno', 38.76), pg_temp.opens('Olga', 38.76);
select pg_temp.act_as('Ana');
select public.set_pitch_location((select venue_id from public.events where id = pg_temp.id('g2')), 38.757, -9.15);
select public.find_players(pg_temp.id('g2'), 10);
select pg_temp.invite('g2', 'Nuno', 'Olga');
select pg_temp.act_as('Nuno');
select pg_temp.answer('g2', true);
select pg_temp.says('Diogo', 'g2', 'going');
select pg_temp.act_as('Carla');
select pg_temp.keep('to', public.add_guest(pg_temp.id('g2'), 'Tó'));

-- ---------- confirming ----------
select lives_ok($$ select pg_temp.sides('Bruno', 'g2', 'Carla Ana Tó Eva', 'Bruno Nuno Diogo') $$, 'the captain confirms');
select is(pg_temp.lineup('g2'), 'Ana+ Bruno- Carla+ Diogo- Nuno- Tó+', 'everyone going has their side, and whoever isn''t going is left out');
select is(pg_temp.told_side('g2'), 'Ana+ Carla+ Diogo- Nuno-', 'everyone with the app is told theirs, except whoever did it');
select is(pg_temp.goes_out('g2', 'sides_confirmed'), pg_temp.at(0, '12:00'), 'right away');
select is(pg_temp.late('g2', 'sides_confirmed'), pg_temp.at(2, '21:00'), 'and it''s worth something until the game ends');
reset role;
select is((select array_agg(coalesce(user_id, guest_id)) from (select * from public.event_sides where user_id is not null order by ctid) s),
  (select array_agg(user_id order by user_id) from public.event_sides where user_id is not null), 'the order they''re kept in gives nothing away about the scores');
select pg_temp.act_as('Carla');
select is((select string_agg(side, ' ' order by side) from public.event_sides where event_id = pg_temp.id('g2')), 'bibs bibs bibs no_bibs no_bibs no_bibs', 'a member sees both sides');
select is((select guest_name from public.event_sides where guest_id is not null), 'Tó', 'a friend by name');
select is_empty($$ select * from public.member_ratings $$, 'and still no score');
select is_empty($$ select 1 from public.notifications where payload::text ~* 'score|rating|total|average' $$, 'not in the alert either');
select pg_temp.act_as('Fábio');
select is_empty($$ select * from public.event_sides $$, 'another team sees nothing');
select pg_temp.act_as('Nuno');
select is_empty($$ select * from public.event_sides $$, 'a found player can''t see who else is there');
select results_eq($$ select status, side from public.my_game_invites() $$, $$ values ('accepted', 'no_bibs') $$, 'only their own side');
select pg_temp.act_as('Olga');
select results_eq($$ select status, side from public.my_game_invites() $$, $$ values ('full', null::text) $$, 'someone who didn''t accept in time has none');

create temp table sent as select pg_temp.claim_alerts() as items;
select is((select count(*)::int from sent, jsonb_array_elements(items) i where i ->> 'type' = 'sides_confirmed' and i ->> 'email' is not null), 0, 'never by email');
select pg_temp.sent();

-- ---------- changing them ----------
select lives_ok($$ select pg_temp.sides('Ana', 'g2', 'Ana Carla Tó', 'Bruno Nuno Diogo') $$, 'the admin can confirm too');
select is(pg_temp.told_side('g2'), '', 'nobody is told again when nothing changed');
select is(pg_temp.outdated('g2'), '', 'nor is the captain');
select pg_temp.sides('Bruno', 'g2', 'Ana Diogo Tó', 'Bruno Nuno Carla');
select is(pg_temp.told_side('g2'), 'Carla-! Diogo+!', 'after a change, only whoever switched');
select pg_temp.sides('Bruno', 'g2', 'Ana Carla Tó', 'Bruno Nuno Diogo');
select is(pg_temp.told_side('g2'), '', 'and if it''s changed back before that goes out, nobody');
select pg_temp.time_is(0, '12:04');
select pg_temp.sides('Ana', 'g2', 'Bruno Nuno Diogo', 'Ana Carla Tó');
select is(pg_temp.told_side('g2'), 'Bruno+ Carla-! Diogo+! Nuno+!', 'the captain hears it when the admin moves them');
select pg_temp.time_is(0, '12:05');
select pg_temp.act_as('Carla');
select public.read_notifications(pg_temp.id('g2'));
select pg_temp.sides('Bruno', 'g2', 'Ana Carla Tó', 'Bruno Nuno Diogo');
select is(pg_temp.told_side('g2'), 'Carla+!', 'someone who already saw it in the app is told it changed back');
select pg_temp.sent();

-- ---------- at night ----------
select pg_temp.time_is(1, '23:30');
select pg_temp.four('g3');
select pg_temp.sides('Bruno', 'g3', 'Ana Bruno', 'Carla Diogo');
select is(pg_temp.goes_out('g3', 'sides_confirmed'), pg_temp.at(2, '09:00'), 'at night it waits for the morning');
select pg_temp.time_is(1, '23:50');
select pg_temp.sides('Bruno', 'g3', 'Carla Bruno', 'Ana Diogo');
select is(pg_temp.told_side('g3', false), 'Ana- Carla+ Diogo-', 'and with a change before then, each gets one alert, with the right side');
select pg_temp.says('Diogo', 'g3', 'not_going');
select is(pg_temp.outdated('g3'), 'Bruno: Diogo left', 'someone drops out at night');
select is(pg_temp.goes_out('g3', 'sides_outdated'), pg_temp.at(2, '09:00'), 'the captain hears it in the morning');
select pg_temp.time_is(2, '09:00');
select pg_temp.claim_alerts();
select is(pg_temp.told_side('g3', false), 'Ana- Carla+', 'whoever isn''t going any more isn''t told a side');
select pg_temp.sent();

-- ---------- people change after the sides are made ----------
select pg_temp.time_is(2, '12:00');
select pg_temp.four('g4');
select pg_temp.sides('Bruno', 'g4', 'Ana Carla', 'Bruno Diogo');
select pg_temp.sent();
select pg_temp.says('Diogo', 'g4', 'not_going');
select is(pg_temp.lineup('g4'), 'Ana+ Bruno- Carla+ (Diogo-)', 'someone who drops out leaves their side, and nobody is moved');
select is(pg_temp.outdated('g4'), 'Bruno: Diogo left', 'the captain is told, and nobody else');
select is(pg_temp.goes_out('g4', 'sides_outdated'), pg_temp.at(2, '12:02'), 'two minutes later');
select is(pg_temp.late('g4', 'sides_outdated'), pg_temp.at(4, '21:00'), 'while the game hasn''t ended');
select pg_temp.says('Diogo', 'g4', 'maybe');
select is(pg_temp.outdated('g4'), 'Bruno: Diogo left', '"Talvez" isn''t "Vou"');
select pg_temp.says('Diogo', 'g4', 'going');
select is(pg_temp.lineup('g4'), 'Ana+ Bruno- Carla+ Diogo-', 'a mistaken tap gives them their side back');
select is(pg_temp.outdated('g4'), '', 'and the captain never hears of it');
select pg_temp.says('Eva', 'g4', 'going');
select is(pg_temp.lineup('g4'), 'Ana+ Bruno- Carla+ Diogo- Eva?', 'someone new has no side');
select is(pg_temp.outdated('g4'), 'Bruno: Eva new', 'the captain is told');
select pg_temp.says('Carla', 'g4', 'not_going');
select is(pg_temp.outdated('g4'), 'Bruno: Carla left Eva new', 'in one alert, with everything that changed');
select pg_temp.sent();
select pg_temp.act_as('Ana');
select pg_temp.keep('ze', public.add_guest(pg_temp.id('g4'), 'Zé'));
select is(pg_temp.outdated('g4'), 'Bruno: Carla left Eva Zé new', 'after it went out, the next change is another alert');
select pg_temp.act_as('Bruno');
select public.read_notifications(pg_temp.id('g4'));
select pg_temp.keep('rui', public.add_guest(pg_temp.id('g4'), 'Rui'));
select is(pg_temp.outdated('g4'), '', 'the captain isn''t told about what they did, or have already seen');
select is(pg_temp.told_side('g4'), '', 'and no player hears about any of it');
select pg_temp.sides('Bruno', 'g4', 'Ana Eva Rui', 'Bruno Diogo Zé');
select is(pg_temp.lineup('g4'), 'Ana+ Bruno- Diogo- Eva+ Rui+ Zé-', 'the captain makes them again');
select is(pg_temp.told_side('g4'), 'Eva+', 'and only whoever didn''t know is told, not as a change');
select pg_temp.act_as('Ana');
select public.remove_guest(pg_temp.id('ze'));
select is(pg_temp.lineup('g4'), 'Ana+ Bruno- Diogo- Eva+ Rui+ (Zé-)', 'a friend taken off the list leaves their side, with their name');
select is(pg_temp.outdated('g4'), 'Bruno: Zé left', 'and the captain is told');
select pg_temp.sides('Ana', 'g4', 'Ana Eva', 'Bruno Diogo Rui');
select is(pg_temp.outdated('g4'), '', 'the admin sorts it out before it goes out: nothing to say');
select pg_temp.says('Carla', 'g4', 'going');
select pg_temp.sides('Ana', 'g4', 'Ana Eva', 'Bruno Diogo Rui');
select is(pg_temp.outdated('g4'), 'Bruno: Carla new', 'unless the admin left someone without a side');
select pg_temp.sent();

-- A game that moves takes its alerts with it.
select pg_temp.says('Eva', 'g4', 'not_going');
reset role;
update public.events set starts_at = pg_temp.at(4, '21:30'), ends_at = pg_temp.at(4, '22:30') where id = pg_temp.id('g4');
select is(pg_temp.late('g4', 'sides_outdated'), pg_temp.at(4, '22:30'), 'a waiting alert follows the game when it moves');
select is((select (n.payload ->> 'starts_at')::timestamptz from public.notifications n join private.notification_queue q on q.notification_id = n.id where n.event_id = pg_temp.id('g4') and n.type = 'sides_outdated' and q.done_at is null), pg_temp.at(4, '21:30'), 'with the new time');

-- ---------- found players ----------
select pg_temp.act_as('Ana');
select pg_temp.says(w, 'g5', 'going') from unnest(array['Ana', 'Bruno', 'Carla']) w;
select pg_temp.act_as('Ana');
select public.find_players(pg_temp.id('g5'), 10);
select pg_temp.invite('g5', 'Nuno', 'Olga');
select pg_temp.sides('Bruno', 'g5', 'Ana Carla', 'Bruno');
select pg_temp.clear();
select pg_temp.act_as('Nuno');
select pg_temp.answer('g5', true);
select is(pg_temp.lineup('g5'), 'Ana+ Bruno- Carla+ Nuno?', 'a player who accepts has no side yet');
select results_eq($$ select side from public.my_game_invites() where event_id = pg_temp.id('g5') $$, $$ values (null::text) $$, 'and sees none');
select is(pg_temp.told('g5', 'invite_accepted') || '/' || pg_temp.outdated('g5'), 'Ana Bruno/', 'the captain hears they''re coming, once');
select pg_temp.sides('Bruno', 'g5', 'Ana Carla', 'Bruno Nuno');
select is(pg_temp.told_side('g5'), 'Nuno-', 'then they''re told their side');
select pg_temp.sent();
select pg_temp.act_as('Nuno');
select pg_temp.answer('g5', false);
select is(pg_temp.told('g5', 'invite_left') || '/' || pg_temp.outdated('g5'), 'Ana Bruno/', 'if they drop out, also once');
select is((select side from public.my_game_invites() where event_id = pg_temp.id('g5')), null, 'and the side is gone from their screen');
select pg_temp.answer('g5', true);
select is((select side from public.my_game_invites() where event_id = pg_temp.id('g5')), 'no_bibs', 'back again, with the same side');
select pg_temp.act_as('Ana');
select public.remove_guest(pg_temp.guest('g5', 'Nuno'));
select is(pg_temp.outdated('g5'), 'Bruno: Nuno left', 'when the admin takes them off, the captain is told about the sides');
select pg_temp.clear();

-- Nuno, still in g2 with a side, joins the team.
select pg_temp.act_as('Nuno');
select public.join_team(current_setting('test.code'));
select is(pg_temp.lineup('g2'), 'Ana+ Bruno- Carla+ Diogo- Nuno- Tó+', 'a found player who joins the team keeps their side');
select is(pg_temp.outdated('g2'), '', 'and there''s nothing to tell');
select is((select count(*)::int from public.event_sides where event_id = pg_temp.id('g2')), 6, 'now they see everyone''s');

-- ---------- leaving the team ----------
select pg_temp.time_is(2, '13:00');
select pg_temp.four('g6');
select pg_temp.sides('Bruno', 'g6', 'Ana Carla', 'Bruno Diogo');
select pg_temp.clear();
select pg_temp.act_as('Diogo');
select lives_ok($$ select public.leave_team(pg_temp.id('team')) $$, 'someone with a side can leave the team');
select is(pg_temp.outdated('g6'), 'Bruno: Diogo left', 'and the captain is told');
select is_empty($$ select * from public.event_sides $$, 'they stop seeing the sides');
select pg_temp.clear();
select pg_temp.act_as('Bruno');
select lives_ok($$ select public.leave_team(pg_temp.id('team')) $$, 'so can the captain');
select is(pg_temp.outdated('g6'), 'Ana: Bruno Diogo left', 'and the new one is told what the sides are missing');
select pg_temp.clear();

-- ---------- at the pitch, a training, and when it's over ----------
select pg_temp.act_as('Eva');
select pg_temp.says(w, 't1', 'going') from unnest(array['Ana', 'Carla', 'Eva', 'Nuno']) w;
select lives_ok($$ select pg_temp.sides('Ana', 't1', 'Ana Carla', 'Eva Nuno') $$, 'a training has sides too');
select is(pg_temp.told_side('t1'), 'Carla+ Eva- Nuno-', 'with the same alerts');
select pg_temp.sent();
select pg_temp.time_is(3, '20:30');
select lives_ok($$ select pg_temp.sides('Ana', 't1', 'Ana Eva', 'Carla Nuno') $$, 'they can be made again at the pitch');
select is(pg_temp.told_side('t1'), 'Carla-! Eva+!', 'and whoever switched is told');
select is((select count(*)::int from jsonb_array_elements(pg_temp.claim_alerts())), 0, 'nobody here has a device');
select is(pg_temp.told_side('t1', false), 'Carla+ Carla-! Eva- Eva+! Nuno-', 'so it''s in the bell, and wasn''t dropped for being late');
select pg_temp.time_is(3, '21:00');
select throws_ok($$ select pg_temp.sides('Ana', 't1', 'Ana Carla', 'Eva Nuno') $$, 'P0001', 'game_over', 'after the end they stay as they were');
select pg_temp.act_as('Ana');
select public.set_event_cancelled(pg_temp.id('g6'), true);
select throws_ok($$ select pg_temp.sides('Ana', 'g6', 'Ana', 'Carla') $$, 'P0001', 'game_cancelled', 'a cancelled game has none to make');

-- ---------- what's deleted takes the sides with it ----------
select pg_temp.time_is(3, '22:00');
select pg_temp.act_as('Ana');
select pg_temp.keep('w0', public.create_event(pg_temp.id('team'), 'game', (now() at time zone 'Europe/Lisbon')::date + 1, '20:00', 60, 'Campo do Bairro', 'Rua A', 4, 5000, 24, true));
select pg_temp.keep('w1', (select id from public.events where series_id = (select series_id from public.events where id = pg_temp.id('w0')) order by starts_at offset 1 limit 1));
reset role;
update public.events set starts_at = starts_at + (pg_temp.day0() - now()::date + 7) * interval '1 day', ends_at = ends_at + (pg_temp.day0() - now()::date + 7) * interval '1 day' where series_id = (select series_id from public.events where id = pg_temp.id('w0'));
select pg_temp.says(w, 'w1', 'going') from unnest(array['Ana', 'Carla', 'Eva']) w;
select pg_temp.sides('Ana', 'w1', 'Ana Carla', 'Eva');
select pg_temp.sent();
select pg_temp.act_as('Ana');
select lives_ok($$ select public.stop_series(pg_temp.id('w0')) $$, 'a weekly game with sides can stop');
select is_empty($$ select * from public.event_sides where event_id = pg_temp.id('w1') $$, 'and they go with the games it deletes');
select isnt(pg_temp.kept(), 0, 'the others'' stay');
select public.remove_member(pg_temp.id('team'), pg_temp.uid(w)) from unnest(array['Carla', 'Eva', 'Nuno']) w;
select lives_ok($$ select public.leave_team(pg_temp.id('team')) $$, 'the last one out deletes the team');
select is(pg_temp.kept(), 0, 'and every side with it');

select * from finish();
rollback;
