-- Finding a player: what nobody can see, who can be found, invites, answers, alerts and their part of the pitch (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(158);

-- On this computer there may be teams, players, alerts, devices and a sender already. These tests start without any.
delete from public.teams;
delete from public.player_locations;
delete from public.notifications;
delete from private.push_subscriptions;
delete from vault.secrets where name = 'notifications_url';

-- Ana is admin, Bruno is captain, Carla and Diogo are members. Fábio has another team. The rest have none.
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
create function pg_temp.pitch(game text) returns uuid language sql security definer as $$ select venue_id from public.events where id = pg_temp.id(game) $$;
/* Someone says roughly where they live and switches "Aberto para jogo" on. 0.01 is about 1 km. */
create function pg_temp.opens(who text, lat numeric, max_km int default 10, days int[] default '{0,1,2,3,4,5,6}') returns void language plpgsql as $$
begin
  perform pg_temp.act_as(who);
  perform public.save_match_area('Alvalade, Lisboa', lat, -9.15);
  perform public.save_match_settings(true, max_km, days, true);
end $$;
/* What the search shows: "Nuno<2 Olga<5". */
create function pg_temp.found(game text, km int default 10) returns text language sql as
  $$ select coalesce(string_agg(name || '<' || up_to_km, ' ' order by up_to_km, name), '') from public.find_players(pg_temp.id(game), km) $$;
create function pg_temp.invite(game text, variadic who text[]) returns int language sql as
  $$ select public.invite_players(pg_temp.id(game), array(select pg_temp.uid(w) from unnest(who) w)) $$;
create function pg_temp.answer(game text, yes boolean) returns text language sql as $$ select public.answer_player_invite(pg_temp.id(game), yes) $$;
/* How the invites stand: "Nuno=accepted Olga=pending". */
create function pg_temp.invites(game text) returns text language sql security definer as $$
  select coalesce(string_agg(name || '=' || status, ' ' order by name), '') from public.player_invites where event_id = pg_temp.id(game) $$;
create function pg_temp.going(game text) returns int language sql security definer as $$ select private.players_going(pg_temp.id(game)) $$;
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
create function pg_temp.forget_searches() returns void language sql security definer as $$ delete from private.player_searches $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as('Ana');
select pg_temp.keep('team', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(who), public.join_team(current_setting('test.code')) from unnest(array['Bruno', 'Carla', 'Diogo']) who;
select pg_temp.act_as('Ana');
select public.set_captain(pg_temp.id('team'), pg_temp.uid('Bruno'));
select pg_temp.keep('g' || n, pg_temp.new_game(n)) from generate_series(1, 9) n;
select pg_temp.keep('unmarked', pg_temp.new_game(3, 'team', 'Campo Novo'));
select pg_temp.act_as('Fábio');
select pg_temp.keep('other', public.create_team('Os Outros', 'Porto'));
select pg_temp.keep('foreign', pg_temp.new_game(3, 'other'));
select pg_temp.move(pg_temp.id('g' || n), n) from generate_series(1, 9) n;
select pg_temp.move(pg_temp.id(g), 3) from unnest(array['unmarked', 'foreign']) g;
select pg_temp.clear();

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('public', t, 'authenticated', array['SELECT'], t || ' is read-only for the app') from unnest(array['player_locations', 'player_invites']) t;
select table_privs_are('public', t, 'anon', array[]::text[], t || ' is closed to logged-out visitors') from unnest(array['player_locations', 'player_invites']) t;
select table_privs_are('public', 'player_locations', 'service_role', array[]::text[], 'not even the sender can read where people live');
select table_privs_are('private', 'player_searches', 'authenticated', array[]::text[], 'nor can the app read who searched where');
select is((select count(*)::int from pg_class where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind = 'r' and not relrowsecurity), 0, 'every table checks who is reading');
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
select is((select string_agg(p.proname, ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('service_role', p.oid, 'execute')),
  'claim_notifications confirm_plan_payment finish_coach_message finish_notifications refund_plan_payment save_plan_session save_vapid_keys start_coach_message', 'the server functions have only their own eight');

-- ---------- "Aberto para jogo" ----------
select pg_temp.act_as('Nuno');
select throws_ok($$ select public.save_match_settings(true, 5, '{0}', true) $$, 'P0001', 'no_area', 'nobody can be found without saying roughly where they are');
select lives_ok($$ select public.save_match_area('  Alvalade, Lisboa ', 38.757349, -9.144821) $$, 'someone without a team can choose an area');
select results_eq($$ select area_label, lat, lon, open_for_match, adult_at from public.player_locations $$, $$ values ('Alvalade, Lisboa', 38.76, -9.14, false, null::timestamptz) $$,
  'the point is rounded to about 1 km, and that alone doesn''t open them to anyone');
select throws_ok($$ select public.save_match_settings(true, 5, '{0}') $$, 'P0001', 'adults_only', 'they have to say they''re 18 or older');
select lives_ok($$ select public.save_match_settings(false, 2, '{3,1,1}') $$, 'the rest can be chosen while it''s off');
select results_eq($$ select open_for_match, max_distance_km::int, available_days::int[] from public.player_locations $$, $$ values (false, 2, '{1,3}'::int[]) $$, 'days are kept in order, once each');
select throws_ok($$ select public.save_match_settings(true, 3, '{0}', true) $$, '23514', null, 'the distance is 2, 5 or 10');
select throws_ok($$ select public.save_match_settings(true, 5, '{7}', true) $$, '23514', null, 'a day is a day of the week');
select throws_ok($$ select public.save_match_settings(true, 5, '{}', true) $$, '23514', null, 'with none, nobody could ever find them');
select throws_ok($$ select public.save_match_area('A', 38.7, -9.1) $$, '23514', null, 'the area needs a name');
select throws_ok($$ select public.save_match_area('Longe', 95, -9.1) $$, '23514', null, 'and has to be on Earth');
select lives_ok($$ select public.save_match_settings(true, 10, '{0,1,2,3,4,5,6}', true) $$, 'then it can be switched on');
select is((select adult_at from public.player_locations), pg_temp.at(0, '12:00'), 'and it''s written down when they said so');
select public.save_match_settings(false, 10, '{0,1,2,3,4,5,6}');
select lives_ok($$ select public.save_match_settings(true, 10, '{0,1,2,3,4,5,6}') $$, 'it''s only asked once');
select throws_ok($$ update public.player_locations set adult_at = null $$, '42501', null, 'nothing can be changed around those rules');
select throws_ok($$ insert into public.player_locations (user_id, area_label, lat, lon) values (pg_temp.uid('Olga'), 'Porto', 41, -8) $$, '42501', null, 'nor written for someone else');

-- ---------- who can be found ----------
-- The pitch is at 38.757. Nuno is 0.3 km away, Olga 3.7 and Paulo 8.1.
select pg_temp.opens('Nuno', 38.76), pg_temp.opens('Olga', 38.79), pg_temp.opens('Paulo', 38.83);
select pg_temp.opens('Quim', 38.79, 2); -- won't go that far
select pg_temp.opens('Rita', 38.76);
select public.save_match_settings(false, 10, '{0,1,2,3,4,5,6}'); -- and closed again
select pg_temp.opens('Sara', 38.76, 10, '{1}'); -- Tuesdays only
select pg_temp.opens('Tito', 38.86); -- 11 km away
select pg_temp.opens('Diogo', 38.76); -- already in the team

select pg_temp.act_as('Carla');
select throws_ok($$ select public.find_players(pg_temp.id('g3'), 10) $$, 'P0001', 'pitch_not_marked', 'a pitch has to be on the map before anyone can search around it');
select throws_ok($$ select public.set_pitch_location(pg_temp.pitch('g3'), 38.757, -9.15) $$, '42501', 'not_staff', 'a member can''t mark it');
select pg_temp.act_as('Fábio');
select throws_ok($$ select public.set_pitch_location(pg_temp.pitch('g3'), 38.757, -9.15) $$, '42501', 'not_staff', 'nor the admin of another team');
select pg_temp.act_as('Bruno');
select throws_ok($$ select public.set_pitch_location(gen_random_uuid(), 38.757, -9.15) $$, '42501', 'not_staff', 'a pitch that doesn''t exist gets the same reply');
select throws_ok($$ select public.set_pitch_location(pg_temp.pitch('g3'), 38.757, null) $$, '23514', null, 'half a point isn''t one');
select lives_ok($$ select public.set_pitch_location(pg_temp.pitch('g3'), 38.757, -9.15) $$, 'the captain can');
select pg_temp.act_as('Ana');
select lives_ok($$ select public.set_pitch_location(pg_temp.pitch('g3'), 38.757, -9.15) $$, 'and the admin');

select pg_temp.act_as('Carla');
select is(pg_temp.found('g3'), 'Nuno<2 Olga<5 Paulo<10', 'any member finds who is open, near enough for both, free that day and not in the team');
select is(pg_temp.found('g3', 5), 'Nuno<2 Olga<5', 'up to 5 km');
select is(pg_temp.found('g3', 2), 'Nuno<2', 'up to 2 km');
select is(pg_temp.found('g3', 3), 'Nuno<2', 'any other distance only gives the bands inside it, so it can''t be used to measure');
select is(pg_temp.found('g1'), 'Nuno<2 Sara<2 Olga<5 Paulo<10', 'on a Tuesday there''s one more');
select results_eq($$ select name, "position", games, up_to_km from public.find_players(pg_temp.id('g3'), 5) $$, $$ values ('Nuno', 'mid', 0, 2), ('Olga', 'gk', 0, 5) $$, 'the search says who they are, their games and a band');
reset role;
select is((select string_agg(a, ' ' order by o) from pg_proc p, unnest(p.proargnames) with ordinality as x (a, o) where p.oid = 'public.find_players(uuid,integer)'::regprocedure),
  'p_event_id p_radius_km user_id name position games up_to_km', 'and nothing else');

-- ---------- nobody sees where anyone lives ----------
select pg_temp.act_as('Carla');
select is((select count(*)::int from public.player_locations), 0, 'a member can''t read anyone''s area');
select pg_temp.act_as('Ana');
select is((select count(*)::int from public.player_locations), 0, 'nor the admin, not even Diogo''s, who is in the team');
select pg_temp.act_as('Olga');
select results_eq($$ select user_id from public.player_locations $$, $$ values (pg_temp.uid('Olga')) $$, 'each player reads only their own');
select is((select count(*)::int from public.profiles where id <> pg_temp.uid('Olga')), 0, 'and being open for a match doesn''t show them anyone else');
select throws_ok($$ select public.find_players(pg_temp.id('g3'), 10) $$, 'P0001', 'game_not_found', 'someone outside the team can''t search for its games');
select throws_ok($$ select public.invite_players(pg_temp.id('g3'), array[pg_temp.uid('Nuno')]) $$, 'P0001', 'game_not_found', 'nor invite');
select pg_temp.act_as('Rita');
select lives_ok($$ select public.forget_match_area() $$, 'an area can be deleted');
select is((select count(*)::int from public.player_locations), 0, 'and it''s gone');

-- ---------- sweeping an area ----------
select pg_temp.act_as('Bruno');
select lives_ok($$ select public.set_pitch_location(pg_temp.pitch('g3'), 38.757 + n * 0.02, -9.15), pg_temp.found('g3') from generate_series(0, 4) n $$, 'someone can search around 5 places in a week');
select public.set_pitch_location(pg_temp.pitch('g3'), 38.9, -9.15);
select throws_ok($$ select pg_temp.found('g3') $$, 'P0001', 'too_many_searches', 'but not a sixth');
select throws_ok($$ select pg_temp.invite('g3', 'Nuno') $$, 'P0001', 'too_many_searches', 'and an invite can''t be used instead, to see who it reaches');
select public.set_pitch_location(pg_temp.pitch('g3'), 38.757, -9.15);
select lives_ok($$ select pg_temp.found('g3') from generate_series(1, 20) $$, 'the usual pitch still works, as often as they like');
select pg_temp.forget_searches();

-- ---------- when there's nothing to fill ----------
select pg_temp.act_as('Ana');
select public.set_rsvp(pg_temp.id('g2'), 'going'), public.add_guest(pg_temp.id('g2'), 'Zé'), public.add_guest(pg_temp.id('g2'), 'Tó'), public.add_guest(pg_temp.id('g2'), 'Quim Z.');
select throws_ok($$ select pg_temp.found('g2') $$, 'P0001', 'game_complete', 'a game with enough players has no search');
select public.set_event_cancelled(pg_temp.id('g1'), true);
select throws_ok($$ select pg_temp.found('g1') $$, 'P0001', 'game_cancelled', 'nor a cancelled one');
select pg_temp.time_is(3, '20:30');
select throws_ok($$ select pg_temp.found('g3') $$, 'P0001', 'game_started', 'nor one that has started');
select pg_temp.time_is(0, '12:00');
select pg_temp.clear();

-- ---------- inviting ----------
select pg_temp.act_as('Carla');
select throws_ok($$ select pg_temp.invite('g3', 'Rita', 'Tito', 'Diogo', 'Sara', 'Vera') $$, 'P0001', 'player_unavailable', 'only people the search shows can be invited');
select is(pg_temp.invite('g3', 'Nuno', 'Olga', 'Tito'), 2, 'any member can invite, and the others are skipped');
select is(pg_temp.invites('g3'), 'Nuno=pending Olga=pending', 'they wait for an answer');
select is(pg_temp.going('g3'), 0, 'and don''t count yet');
select is(pg_temp.found('g3'), 'Paulo<10', 'they leave the search');
select throws_ok($$ select pg_temp.invite('g3', 'Nuno') $$, 'P0001', 'player_unavailable', 'and can''t be invited twice');
select is(pg_temp.told('g3', 'player_invited'), 'Nuno Olga', 'they''re told');
reset role;
select results_eq($$ select payload ->> 'by', (payload ->> 'each_cents')::int, payload ->> 'team', payload ->> 'venue' from public.notifications where type = 'player_invited' and user_id = pg_temp.uid('Nuno') $$,
  $$ values ('Carla', 1250, 'Quintas FC', 'Campo do Bairro') $$, 'by whom, where and for how much');
select pg_temp.act_as('Diogo');
select is((select count(*)::int from public.player_invites), 2, 'the team sees who was invited');
select pg_temp.act_as('Fábio');
select is((select count(*)::int from public.player_invites), 0, 'other teams don''t');

-- ---------- what someone invited sees ----------
select pg_temp.act_as('Nuno');
select results_eq($$ select team, invited_by, kind, starts_at, ends_at, cancelled, venue, address, lat, lon, each_cents, going, min_players, status from public.my_game_invites() $$,
  $$ values ('Quintas FC', 'Carla', 'game', pg_temp.at(3, '20:00'), pg_temp.at(3, '21:00'), false, 'Campo do Bairro', 'Rua A', 38.75700, -9.15000, 1250, 0, 4, 'pending') $$, 'the team, who invited them, when, where, the price and how many are going');
select is((select count(*)::int from public.events) + (select count(*)::int from public.venues) + (select count(*)::int from public.teams) + (select count(*)::int from public.rsvps)
  + (select count(*)::int from public.event_guests) + (select count(*)::int from public.team_members) + (select count(*)::int from public.player_invites) + (select count(*)::int from public.profiles where id <> pg_temp.uid('Nuno')), 0,
  'and nothing of the team itself: no names, no answers, no other games');
select throws_ok($$ select public.set_rsvp(pg_temp.id('g3'), 'going') $$, 'P0001', 'game_not_found', 'they can''t answer as if they were in the team');
select throws_ok($$ select public.add_guest(pg_temp.id('g3'), 'Amigo') $$, 'P0001', 'game_not_found', 'nor bring guests');
select throws_ok($$ select pg_temp.answer('g4', true) $$, 'P0001', 'no_invite', 'nor join a game they weren''t invited to');
select pg_temp.act_as('Paulo');
select throws_ok($$ select pg_temp.answer('g3', true) $$, 'P0001', 'no_invite', 'nobody can use someone else''s invite');
select is((select count(*)::int from public.my_game_invites()), 0, 'or see it');

-- ---------- yes ----------
select pg_temp.sent();
select pg_temp.act_as('Nuno');
select is(pg_temp.answer('g3', true), 'accepted', 'accepting');
select is(pg_temp.answer('g3', true), 'accepted', 'twice is the same as once');
select is(pg_temp.going('g3'), 1, 'counts as one more');
select is(pg_temp.told('g3', 'invite_accepted'), 'Bruno Carla', 'whoever invited them and the captain are told, and nobody else');
select is((select count(*)::int from public.events) + (select count(*)::int from public.event_guests) + (select count(*)::int from public.team_members), 0, 'they still see nothing else of the team');
select pg_temp.act_as('Diogo');
select results_eq($$ select name, user_id, added_by from public.event_guests where event_id = pg_temp.id('g3') $$, $$ values ('Nuno', pg_temp.uid('Nuno'), pg_temp.uid('Carla')) $$, 'the team sees them among the guests');
select is((select count(*)::int from public.team_members where user_id = pg_temp.uid('Nuno')), 0, 'and they''re not in the team');
select pg_temp.act_as('Fábio');
select public.set_pitch_location(pg_temp.pitch('foreign'), 38.757, -9.15);
select is(pg_temp.found('foreign'), 'Diogo<2 Olga<5 Paulo<10', 'someone playing at that hour isn''t found for another game, and a member of one team can be found by another');

-- ---------- no, and dropping out ----------
select pg_temp.act_as('Olga');
select is(pg_temp.answer('g3', false), 'declined', 'saying no');
select is(pg_temp.told('g3', 'invite_left'), '', 'bothers nobody');
select pg_temp.act_as('Carla');
select is(pg_temp.found('g3'), 'Paulo<10', 'and they can''t be asked again for this game');
select throws_ok($$ select pg_temp.invite('g3', 'Olga') $$, 'P0001', 'player_unavailable', 'not even directly');
select pg_temp.act_as('Olga');
select is(pg_temp.answer('g3', true), 'accepted', 'but they can change their mind while there''s room');
select pg_temp.sent();
select pg_temp.act_as('Nuno');
select is(pg_temp.answer('g3', false), 'left', 'dropping out after a yes');
select is(pg_temp.going('g3'), 1, 'frees the place');
select is(pg_temp.told('g3', 'invite_left'), 'Bruno Carla', 'and the same people are told');
select pg_temp.clear();
select pg_temp.time_is(2, '23:30');
select is(pg_temp.answer('g3', true), 'accepted', 'at night, back in');
select is(pg_temp.goes_out('g3', 'invite_accepted'), pg_temp.at(3, '09:00'), 'the news waits for the morning');
select is(pg_temp.answer('g3', false), 'left', 'and out again');
select is(pg_temp.told('g3', 'invite_accepted') || pg_temp.told('g3', 'invite_left'), '', 'then there''s nothing to tell');
select pg_temp.answer('g3', true);
select pg_temp.act_as('Carla');
select public.read_notifications(pg_temp.id('g3'));
select pg_temp.act_as('Nuno');
select pg_temp.answer('g3', false);
select is(pg_temp.told('g3', 'invite_left'), 'Carla', 'except to who had already seen it in the app');
select pg_temp.clear();
select pg_temp.time_is(0, '12:00');

-- ---------- when whoever invited them changes their mind ----------
select pg_temp.act_as('Carla');
select pg_temp.invite('g6', 'Olga');
select pg_temp.act_as('Olga');
select pg_temp.answer('g6', true);
select pg_temp.act_as('Carla');
select public.set_rsvp(pg_temp.id('g6'), 'not_going');
select is(pg_temp.going('g6'), 1, 'a found player keeps the place when whoever invited them says "Não vou"');
select public.leave_team(pg_temp.id('team'));
select is(pg_temp.going('g6'), 1, 'and when they leave the team');
select pg_temp.clear();
select pg_temp.act_as('Olga');
select is((select status || ' ' || going from public.my_game_invites() where event_id = pg_temp.id('g6')), 'accepted 1', 'and sees the same');
select pg_temp.answer('g6', false);
select is(pg_temp.told('g6', 'invite_left'), 'Bruno', 'only people still in the team hear if they drop out');
select pg_temp.act_as('Carla');
select public.join_team(current_setting('test.code'));
reset role;
delete from public.player_invites where event_id = pg_temp.id('g6');
update public.profiles set display_name = repeat('O', 40) where id = pg_temp.uid('Olga');
select pg_temp.act_as('Carla');
select pg_temp.invite('g6', 'Olga');
select pg_temp.act_as('Olga');
select lives_ok($$ select pg_temp.answer('g6', true) $$, 'someone with the longest name allowed can accept');
reset role;
delete from public.player_invites where event_id = pg_temp.id('g6');
delete from public.event_guests where event_id = pg_temp.id('g6');
update public.profiles set display_name = 'Olga' where id = pg_temp.uid('Olga');
select pg_temp.clear();

-- ---------- enough players ----------
select pg_temp.act_as('Carla');
select pg_temp.invite('g4', 'Nuno', 'Olga', 'Paulo');
select pg_temp.sent();
select public.set_rsvp(pg_temp.id('g4'), 'going');
select pg_temp.act_as('Diogo');
select public.set_rsvp(pg_temp.id('g4'), 'going');
select pg_temp.act_as('Nuno');
select pg_temp.answer('g4', true);
select is(pg_temp.invites('g4'), 'Nuno=accepted Olga=pending Paulo=pending', 'with one place left, the others can still take it');
select pg_temp.act_as('Olga');
select is(pg_temp.answer('g4', true), 'accepted', 'the first one gets it');
select is(pg_temp.invites('g4'), 'Nuno=accepted Olga=accepted Paulo=full', 'and the invites that are left close');
select is(pg_temp.told('g4', 'invite_accepted'), 'Bruno Bruno Carla Carla', 'one alert for each player who said yes');
select is(pg_temp.told('g4', 'invite_full'), 'Paulo', 'those players are told');
select pg_temp.act_as('Paulo');
select throws_ok($$ select pg_temp.answer('g4', true) $$, 'P0001', 'game_complete', 'they can''t get in any more');
select results_eq($$ select team, status, venue, address, lat, each_cents, going, min_players from public.my_game_invites() where event_id = pg_temp.id('g4') $$,
  $$ values ('Quintas FC', 'full', null::text, null::text, null::numeric, null::int, null::int, null::int) $$, 'nor see how the game is going');
select pg_temp.sent();
select pg_temp.act_as('Olga');
select pg_temp.answer('g4', false);
select pg_temp.act_as('Carla');
select is(pg_temp.found('g4'), 'Paulo<10', 'when a place opens again, they can be found');
select is(pg_temp.invite('g4', 'Paulo'), 1, 'and invited again');
select is(pg_temp.invites('g4'), 'Nuno=accepted Olga=left Paulo=pending', 'from the start');
select is(pg_temp.told('g4', 'player_invited'), 'Nuno Olga Paulo Paulo', 'and they''re told again');
select pg_temp.sent();
select pg_temp.act_as('Bruno');
select public.set_rsvp(pg_temp.id('g4'), 'going');
select is(pg_temp.invites('g4'), 'Nuno=accepted Olga=left Paulo=full', 'a "Vou" from the team can take the last place too');
select pg_temp.invite('g5', 'Nuno', 'Olga');
select pg_temp.sent();
select public.add_guest(pg_temp.id('g5'), 'Zé'), public.add_guest(pg_temp.id('g5'), 'Tó');
select is(pg_temp.invites('g5'), 'Nuno=pending Olga=pending', 'two are still missing');
select public.update_event(pg_temp.id('g5'), pg_temp.day0() + 5, '20:00', 60, 'Campo do Bairro', 'Rua A', 2, 5000, 24, 'one');
select is(pg_temp.invites('g5'), 'Nuno=full Olga=full', 'and so can a game that now needs fewer');
select pg_temp.act_as('Carla');
select pg_temp.time_is(0, '23:30');
select pg_temp.invite('g6', 'Paulo');
select public.add_guest(pg_temp.id('g6'), 'G' || n) from generate_series(10, 13) n;
select is(pg_temp.told('g6', 'player_invited') || pg_temp.told('g6', 'invite_full'), '', 'an invite that closes before the morning never goes out, nor the news that it closed');
select pg_temp.invite('g7', 'Paulo');
select pg_temp.act_as('Paulo');
select public.read_notifications(pg_temp.id('g7'));
select pg_temp.act_as('Carla');
select public.add_guest(pg_temp.id('g7'), 'H' || n) from generate_series(1, 10) n where pg_temp.going('g7') < 10;
select is(pg_temp.told('g7', 'invite_full'), 'Paulo', 'unless they had already seen the invite in the app');
reset role;
delete from public.event_guests where event_id = pg_temp.id('g7');
delete from public.player_invites where event_id = pg_temp.id('g7');
delete from public.notifications where event_id = pg_temp.id('g7');
select pg_temp.time_is(0, '12:00');

-- ---------- a pitch that moves ----------
select pg_temp.act_as('Ana');
select pg_temp.keep('moved', pg_temp.new_game(5, 'team', 'Campo Novo'));
select public.set_pitch_location(pg_temp.pitch('moved'), 38.757, -9.15);
select public.update_event(pg_temp.id('moved'), pg_temp.day0() + 5, '20:00', 60, 'Campo Novo', ' rua a', 4, 5000, 24, 'one');
select is((select lat from public.venues where id = pg_temp.pitch('moved')), 38.757, 'the same address, typed another way, keeps the mark on the map');
select public.update_event(pg_temp.id('moved'), pg_temp.day0() + 5, '20:00', 60, 'Campo Novo', 'Rua B', 4, 5000, 24, 'one');
select is((select lat from public.venues where id = pg_temp.pitch('moved')), null, 'another address takes the mark away, so nobody is sent to the old place');
select public.set_event_cancelled(pg_temp.id('moved'), true);
select pg_temp.clear();

-- ---------- limits ----------
select pg_temp.act_as('Fábio');
select pg_temp.keep('f' || n, pg_temp.new_game(10 + n, 'other')) from generate_series(1, 6) n;
select pg_temp.move(pg_temp.id('f' || n), 10 + n) from generate_series(1, 6) n;
select pg_temp.clear();
select is((select sum(pg_temp.invite('f' || n, 'Paulo'))::int from generate_series(1, 5) n), 5, 'someone can have 5 invites to answer');
select is(pg_temp.found('f6'), 'Diogo<2 Nuno<2 Olga<5', 'and is left alone after that');
reset role;
insert into public.player_invites (event_id, team_id, user_id, name, created_at)
  select pg_temp.id('f6'), pg_temp.id('other'), pg_temp.uid(n), (pg_temp.names())[n], private.clock() from unnest(array[1, 2, 3, 4, 5, 7, 8, 9, 10, 14, 15, 16, 17, 18]) n;
select pg_temp.act_as('Fábio');
select is(pg_temp.invite('f6', 'Olga', 'Nuno'), 1, 'a game can have 15 players waiting to answer');
select is((select status from public.player_invites where event_id = pg_temp.id('f6') and user_id = pg_temp.uid('Nuno')), 'pending', 'the nearest go first');
select throws_ok($$ select pg_temp.invite('f6', 'Olga') $$, 'P0001', 'too_many_invites', 'and then no more');

-- ---------- when the game changes ----------
select pg_temp.act_as('Carla');
select pg_temp.invite('g7', 'Nuno', 'Olga');
select pg_temp.act_as('Nuno');
select pg_temp.answer('g7', true);
select pg_temp.clear();
select pg_temp.act_as('Ana');
select public.update_event(pg_temp.id('g7'), pg_temp.day0() + 7, '21:30', 60, 'Campo do Bairro', 'Rua A', 4, 5000, 24, 'one');
select is(pg_temp.told('g7', 'event_changed'), 'Bruno Carla Diogo Nuno', 'a found player hears about another hour, like the team');
select pg_temp.move(pg_temp.id('g7'), 7);
select public.set_event_cancelled(pg_temp.id('g7'), true);
select is(pg_temp.told('g7', 'event_cancelled'), 'Bruno Carla Diogo Nuno', 'and that it''s off');
select pg_temp.act_as('Olga');
select throws_ok($$ select pg_temp.answer('g7', true) $$, 'P0001', 'game_cancelled', 'nobody can accept it then');
select is((select cancelled from public.my_game_invites() where event_id = pg_temp.id('g7')), true, 'and they can see why');
select pg_temp.sent();
select pg_temp.act_as('Ana');
select public.set_event_cancelled(pg_temp.id('g7'), false);
select is(pg_temp.told('g7', 'event_restored'), 'Bruno Carla Diogo Nuno', 'and if it''s back on');

-- ---------- taken off the list ----------
select pg_temp.clear();
select pg_temp.act_as('Diogo');
select throws_ok($$ select public.remove_guest(g.id) from public.event_guests g where g.event_id = pg_temp.id('g7') $$, '42501', 'not_your_guest', 'a member can''t take off someone else''s find');
select pg_temp.act_as('Bruno');
select lives_ok($$ select public.remove_guest(g.id) from public.event_guests g where g.event_id = pg_temp.id('g7') $$, 'the captain can');
select is(pg_temp.told('g7', 'invite_removed'), 'Nuno', 'and the player is told');
select is(pg_temp.invites('g7'), 'Nuno=removed Olga=pending', 'it''s written down');
select is(pg_temp.found('g7'), '', 'they aren''t asked again');
select pg_temp.act_as('Nuno');
select throws_ok($$ select pg_temp.answer('g7', true) $$, 'P0001', 'no_invite', 'nor can they walk back in');
select is((select venue from public.my_game_invites() where event_id = pg_temp.id('g7')), null, 'or follow the game');

-- ---------- a weekly game that stops ----------
select pg_temp.act_as('Ana');
select pg_temp.keep('w0', public.create_event(pg_temp.id('team'), 'game', (now() at time zone 'Europe/Lisbon')::date + 1, '20:00', 60, 'Campo do Bairro', 'Rua A', 4, 5000, 24, true));
reset role;
select pg_temp.keep('w1', (select id from public.events where series_id = (select series_id from public.events where id = pg_temp.id('w0')) order by starts_at offset 1 limit 1));
insert into public.event_guests (event_id, team_id, user_id, name) values (pg_temp.id('w1'), pg_temp.id('team'), pg_temp.uid('Vera'), 'Vera');
select pg_temp.act_as('Ana');
select public.stop_series(pg_temp.id('w0'));
reset role;
select results_eq($$ select type, event_id, payload ->> 'team' from public.notifications where user_id = pg_temp.uid('Vera') $$, $$ values ('event_cancelled', null::uuid, 'Quintas FC') $$, 'a player found for a later week hears that it''s off, even though the game is gone');

-- ---------- joining the team ----------
select pg_temp.act_as('Carla');
select pg_temp.invite('g8', 'Olga', 'Nuno');
select pg_temp.act_as('Olga');
select pg_temp.answer('g8', true);
select public.join_team(current_setting('test.code'));
select results_eq($$ select status from public.rsvps where event_id = pg_temp.id('g8') and user_id = pg_temp.uid('Olga') $$, $$ values ('going') $$, 'a found player who joins the team is a member with a "Vou"');
select is(pg_temp.going('g8'), 1, 'counted once');
select is((select count(*)::int from public.event_guests where user_id = pg_temp.uid('Olga')) + (select count(*)::int from public.my_game_invites()), 0, 'and no longer a guest');
select public.leave_team(pg_temp.id('team'));

-- ---------- alerts on their way out ----------
reset role;
select pg_temp.clear();
insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) values (pg_temp.uid('Nuno'), 'https://fcm.googleapis.com/x', repeat('a', 87), repeat('b', 22));
select pg_temp.time_is(0, '22:00');
select pg_temp.act_as('Bruno');
select pg_temp.invite('g9', 'Nuno', 'Olga');
select results_eq($$ select i ->> 'type', i ->> 'email', jsonb_array_length(i -> 'devices') from jsonb_array_elements(pg_temp.claim_alerts()) i $$, $$ values ('player_invited', null::text, 1) $$, 'an invite goes to a phone with notifications on, and nobody gets an email');
select pg_temp.act_as('Olga');
select pg_temp.answer('g9', true);
select pg_temp.clear();
select pg_temp.act_as('Ana');
select public.set_event_cancelled(pg_temp.id('g9'), true);
select is((select string_agg(i ->> 'email', ' ' order by i ->> 'email') from jsonb_array_elements(pg_temp.claim_alerts()) i), 'm2@test.local m3@test.local m4@test.local', 'a cancelled game is emailed to the team, not to a found player');
select pg_temp.time_is(0, '12:00');

-- ---------- their part of the pitch ----------
select pg_temp.act_as('Bruno');
select pg_temp.time_is(4, '20:30');
select pg_temp.clear();
select throws_ok($$ select public.record_expense(pg_temp.id('g4'), pg_temp.uid('Bruno'), 5000, jsonb_build_array(jsonb_build_object('user_id', pg_temp.uid('Paulo'), 'plays', true))) $$, 'P0001', 'not_member', 'someone who was only invited can''t be charged');
select pg_temp.keep('x', public.record_expense(pg_temp.id('g4'), pg_temp.uid('Bruno'), 5000,
  (select jsonb_agg(jsonb_build_object('user_id', pg_temp.uid(w), 'plays', true, 'guests', 0)) from unnest(array['Bruno', 'Carla', 'Diogo', 'Nuno']) w)));
select results_eq($$ select name, amount_cents, status from public.expense_shares where user_id = pg_temp.uid('Nuno') $$, $$ values ('Nuno', 1250, 'owed') $$, 'a found player owes their own part');
reset role;
select results_eq($$ select user_id = pg_temp.uid('Nuno'), (payload ->> 'amount_cents')::int, payload ? 'total_cents' from public.notifications where type = 'expense_created' and user_id = pg_temp.uid('Nuno') $$, $$ values (true, 1250, false) $$, 'they''re told how much, and not the total');
select pg_temp.keep('own', (select id from public.expense_shares where user_id = pg_temp.uid('Nuno'))), pg_temp.keep('carlas', (select id from public.expense_shares where user_id = pg_temp.uid('Carla')));
select pg_temp.act_as('Nuno');
select results_eq($$ select team, venue, payer, amount_cents, status, event_id = pg_temp.id('g4') from public.my_guest_payments() $$, $$ values ('Quintas FC', 'Campo do Bairro', 'Bruno', 1250, 'owed', true) $$, 'they see what they owe and to whom');
select is((select count(*)::int from public.expenses) + (select count(*)::int from public.expense_shares), 0, 'and nothing about the others');
select throws_ok($$ select public.settle_share(pg_temp.id('own'), 'received') $$, '42501', 'not_payer', 'they can''t say their own part arrived');
select throws_ok($$ select public.settle_share(pg_temp.id('carlas'), 'received') $$, '42501', 'not_payer', 'nor touch someone else''s');
select throws_ok($$ select public.delete_expense(pg_temp.id('x')) $$, '42501', 'not_payer', 'delete the payment');
select throws_ok($$ select public.remind_expense(pg_temp.id('x')) $$, '42501', 'not_payer', 'or remind anyone');
select is(public.claim_share(pg_temp.id('x'), true), 'claimed_paid', 'they can say "Já paguei"');
select is((select status from public.my_guest_payments()), 'claimed_paid', 'and see that it''s waiting');
select pg_temp.act_as('Bruno');
select is(public.settle_share((select id from public.expense_shares where user_id = pg_temp.uid('Nuno')), 'not_received'), 'owed', 'whoever paid answers as with anyone else');
select is((select people from public.remind_expense(pg_temp.id('x'))), 3, 'and "Lembrar" reaches them');
select is(public.settle_share((select id from public.expense_shares where user_id = pg_temp.uid('Nuno')), 'received'), 'confirmed', 'until the money is there');
select pg_temp.act_as('Paulo');
select is((select count(*)::int from public.my_guest_payments()), 0, 'someone who didn''t play owes nothing');
select throws_ok($$ select public.claim_share(pg_temp.id('x'), true) $$, 'P0001', 'expense_not_found', 'and can''t touch the payment');
select pg_temp.act_as('Nuno');
select pg_temp.time_is(4, '22:00');
select results_eq($$ select event_id = pg_temp.id('g4'), status from public.my_game_invites() where event_id = pg_temp.id('g4') $$, $$ values (true, 'accepted') $$, 'afterwards they still see the game they played');
select pg_temp.time_is(8, '12:00');
select pg_temp.act_as('Carla');
reset role;
select is(private.games_played(pg_temp.uid('Nuno')), 1, 'and it counts as one of their games');
delete from auth.users where id = pg_temp.uid('Nuno');
select is((select count(*)::int from public.event_guests where name = 'Nuno') + (select count(*)::int from public.player_invites where name = 'Nuno')
  + (select count(*)::int from public.player_locations where user_id = pg_temp.uid('Nuno')), 0, 'deleting the account takes the area, the invites and the places with it');

select * from finish();
rollback;
