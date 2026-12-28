-- Matches between teams: challenging, accepting, changing, cancelling, and what each side can see (run with: npm run db:test)
begin;
create extension if not exists pgtap with schema extensions;
select plan(189);

-- On this computer there may be teams, alerts and a sender already (seed.sql). These tests start without any.
delete from public.teams;
delete from public.notifications;
delete from vault.secrets where name in ('notifications_url', 'vapid_public', 'vapid_private');
update private.billing set launch_at = null;

-- Quintas FC: Ana is admin, Bruno is captain, Carla is a member. Os Outros: Eva is admin, Fábio is captain, Gil is a member.
-- Hugo has a third team, and Inês has none.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'm' || n || '@test.local' from generate_series(1, 9) n;
insert into public.profiles (id, display_name, position)
  select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
    (array['Ana', 'Bruno', 'Carla', 'Diogo', 'Eva', 'Fábio', 'Gil', 'Hugo', 'Inês'])[n], 'mid'
  from generate_series(1, 9) n;

create function pg_temp.uid(n int) returns uuid language sql as
  $$ select ('00000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.keep(name text, value uuid) returns uuid language sql as $$ select set_config('test.' || name, value::text, true)::uuid $$;
create function pg_temp.id(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
create function pg_temp.day(days int) returns date language sql stable as $$ select (now() at time zone 'Europe/Lisbon')::date + days $$;
create function pg_temp.at(days int, clock time) returns timestamptz language sql stable as $$ select (pg_temp.day(days) + clock) at time zone 'Europe/Lisbon' $$;

-- The alerts go by private.clock(). Here it says whatever the test needs.
create or replace function private.clock() returns timestamptz language sql stable set search_path = '' as
  $$ select current_setting('test.now')::timestamptz $$;
create function pg_temp.time_is(days int, clock time) returns void language sql as $$ select set_config('test.now', pg_temp.at(days, clock)::text, true) $$;

/* A match at the usual pitch, `days` from today at 21:00, €25 for each team. */
create function pg_temp.challenge(days int, opponent text default 'Os Outros', opponent_id uuid default null, venue text default 'Campo do Bairro',
  address text default 'Rua A, Lisboa', team text default 'home', clock time default '21:00') returns uuid language sql as
  $$ select public.create_match(pg_temp.id(team), pg_temp.day(days), clock, 60, venue, address, 5, 2500, 24, opponent, opponent_id) $$;
create function pg_temp.edit(event text, days int, clock time, venue text default 'Campo do Bairro', address text default 'Rua A, Lisboa',
  cost int default 2500, minimum int default 5, opponent text default 'Os Outros', opponent_id uuid default null) returns text language sql as
  $$ select public.update_match(pg_temp.id(event), pg_temp.day(days), clock, 60, venue, address, minimum, cost, 24, opponent, opponent_id) $$;
create function pg_temp.code(event text) returns text language sql security definer as
  $$ select m.code from private.matches m join public.events e on e.match_id = m.id where e.id = pg_temp.id(event) $$;
/* Says yes to what the link shows right now. */
create function pg_temp.accept(event text, team text) returns uuid language sql as
  $$ select public.accept_challenge(pg_temp.code(event), pg_temp.id(team), public.challenge_preview(pg_temp.code(event)) ->> 'terms') $$;
create function pg_temp.seen(event text) returns jsonb language sql as $$ select match from public.event_matches(p_event_id => pg_temp.id(event)) $$;
create function pg_temp.change_id(event text) returns uuid language sql as $$ select (pg_temp.seen(event) -> 'change' ->> 'id')::uuid $$;
/* Who has an alert of this type about this game: "Ana Bruno". */
create function pg_temp.told(event text, kind text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  where n.event_id = pg_temp.id(event) and n.type = kind $$;
create function pg_temp.challenged(event text) returns text language sql security definer as $$
  select coalesce(string_agg(p.display_name, ' ' order by p.display_name), '') from public.notifications n join public.profiles p on p.id = n.user_id
  join public.events e on e.match_id = n.match_id where e.id = pg_temp.id(event) and n.type = 'match_challenged' $$;
create function pg_temp.payload(event text, kind text) returns jsonb language sql security definer as
  $$ select payload from public.notifications where event_id = pg_temp.id(event) and type = kind limit 1 $$;
create function pg_temp.game(event text) returns public.events language sql security definer as $$ select * from public.events where id = pg_temp.id(event) $$;
create function pg_temp.venue(event text) returns text language sql security definer as
  $$ select v.name || ' · ' || v.address from public.events e join public.venues v on v.id = e.venue_id where e.id = pg_temp.id(event) $$;
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.notifications $$;
create function pg_temp.sent() returns void language sql security definer as $$ update private.notification_queue set done_at = private.clock(), outcome = 'push' $$;
create function pg_temp.alerts() returns int language sql security definer as $$ select count(*)::int from public.notifications $$;
create function pg_temp.matches() returns int language sql security definer as $$ select count(*)::int from private.matches $$;
/* The types the sender gets when it asks now. */
create function pg_temp.claimed() returns text language plpgsql security definer as $$
begin
  perform private.claim_notifications(private.secret('notifications_key'));
  return (select coalesce(string_agg(distinct n.type, ' ' order by n.type), '') from public.notifications n join private.notification_queue q on q.notification_id = n.id
    where q.done_at is not null or q.leased_until is not null);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.time_is(0, '12:00');
select pg_temp.act_as(1);
select pg_temp.keep('home', public.create_team('Quintas FC', 'Lisboa'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(2, 3) n;
select pg_temp.act_as(1);
select public.set_captain(pg_temp.id('home'), pg_temp.uid(2));
select pg_temp.act_as(5);
select pg_temp.keep('away', public.create_team('Os Outros', 'Porto'));
select set_config('test.code', (select code from public.team_invites), true);
select pg_temp.act_as(n), public.join_team(current_setting('test.code')) from generate_series(6, 7) n;
select pg_temp.act_as(5);
select public.set_captain(pg_temp.id('away'), pg_temp.uid(6));
select pg_temp.act_as(8);
select pg_temp.keep('third', public.create_team('Domingueiros', 'Braga'));

-- ---------- nothing is open by accident ----------
reset role;
select table_privs_are('private', 'matches', r, array[]::text[], 'the shared part of a match is closed to ' || r) from unnest(array['anon', 'authenticated', 'service_role']) r;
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
  'nor can the app call the helpers behind them');

-- ---------- challenging ----------
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.challenge(5) $$, '42501', 'not_staff', 'a plain member can''t challenge another team');
select pg_temp.act_as(8);
select throws_ok($$ select pg_temp.challenge(5) $$, '42501', 'not_staff', 'nor can someone from another one');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.challenge(-1) $$, 'P0001', 'bad_date', 'a match can''t be in the past');
select throws_ok($$ select pg_temp.challenge(5, 'X') $$, '23514', null, 'and the other team needs a name');
select lives_ok($$ select pg_temp.keep('game', pg_temp.challenge(5)) $$, 'the admin books a match against a team that isn''t here');
select results_eq($$ select kind, starts_at, ends_at - starts_at, min_players::int, cost_cents, series_id from pg_temp.game('game') $$,
  $$ values ('game'::text, pg_temp.at(5, '21:00'), interval '1 hour', 5, 2500, null::uuid) $$, 'it''s a game of the team like any other');
select is(pg_temp.told('game', 'event_created'), 'Bruno Carla', 'the players are told at once');
select is(pg_temp.payload('game', 'event_created') ->> 'opponent', 'Os Outros', 'and who it''s against');
select is(pg_temp.seen('game') - 'code', '{"opponent": "Os Outros", "linked": false, "city": null, "captain": null, "invited": null, "declined": false}'::jsonb,
  'the admin sees that nobody has accepted');
select ok(pg_temp.seen('game') ->> 'code' ~ '^[2-9A-HJ-NP-Z]{8}$', 'and the code for the link');
select pg_temp.act_as(3);
select lives_ok($$ select public.set_rsvp(pg_temp.id('game'), 'going') $$, 'a member can already answer');
select is(pg_temp.seen('game'), '{"opponent": "Os Outros", "linked": false, "city": null, "captain": null}'::jsonb, 'but doesn''t get the link');
select is((select count(*)::int from public.event_matches(pg_temp.id('home'))), 1, 'the team''s matches come together');
select pg_temp.act_as(7);
select is_empty($$ select * from public.event_matches(pg_temp.id('home')) $$, 'and nobody outside the team gets them');
select is_empty($$ select * from public.event_matches(p_event_id => pg_temp.id('game')) $$, 'not even one by one');

-- ---------- opening the link ----------
select is(public.challenge_preview('AAAAAAAA'), '{"state": "not_found"}'::jsonb, 'a code that doesn''t exist says so');
select is(public.challenge_preview(pg_temp.code('game')) - 'terms' - 'starts_at' - 'ends_at',
  '{"state": "open", "team": "Quintas FC", "city": "Lisboa", "captain": "Bruno", "venue": "Campo do Bairro", "address": "Rua A, Lisboa", "cost_cents": 2500, "teams": [], "plays_elsewhere": true}'::jsonb,
  'a member of another team sees who, where and how much, but has no team to accept with');
select is((public.challenge_preview(lower(pg_temp.code('game'))) ->> 'starts_at')::timestamptz, pg_temp.at(5, '21:00'), 'and when, however the code is typed');
select throws_ok($$ select pg_temp.accept('game', 'away') $$, '42501', 'not_staff', 'they can''t accept');
select pg_temp.act_as(9);
select is(public.challenge_preview(pg_temp.code('game')) ->> 'plays_elsewhere', 'false', 'someone without a team is told apart');
select pg_temp.act_as(3);
select is(public.challenge_preview(pg_temp.code('game')) ->> 'event_id', pg_temp.id('game')::text, 'someone from the challenging team is taken to their game');
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.accept('game', 'home') $$, 'P0001', 'own_challenge', 'a team can''t accept its own challenge');
select pg_temp.act_as(6);
select is(public.challenge_preview(pg_temp.code('game')) -> 'teams' -> 0 ->> 'name', 'Os Outros', 'the other captain can accept with their team');

-- What they say yes to is what they saw.
select set_config('test.terms', public.challenge_preview(pg_temp.code('game')) ->> 'terms', true);
select pg_temp.act_as(2);
select is(pg_temp.edit('game', 6, '20:00', cost => 3000), 'saved', 'while nobody has accepted, the captain changes everything at once');
select is((pg_temp.game('game')).starts_at, pg_temp.at(6, '20:00'), 'with another day');
select pg_temp.act_as(6);
select throws_ok($$ select public.accept_challenge(pg_temp.code('game'), pg_temp.id('away'), current_setting('test.terms')) $$, 'P0001', 'match_changed',
  'a yes to the old day doesn''t count');
select throws_ok($$ select public.accept_challenge('AAAAAAAA', pg_temp.id('away'), '') $$, 'P0001', 'challenge_not_found', 'nor to a match that doesn''t exist');
select throws_ok($$ select public.accept_challenge(null, pg_temp.id('away'), '') $$, 'P0001', 'challenge_not_found', 'or to nothing');

-- ---------- accepting ----------
select pg_temp.clear();
select lives_ok($$ select pg_temp.keep('theirs', pg_temp.accept('game', 'away')) $$, 'the other captain accepts');
select results_eq($$ select team_id, starts_at, ends_at, min_players::int, cost_cents, deadline_hours::int, status from pg_temp.game('theirs') $$,
  $$ select pg_temp.id('away'), starts_at, ends_at, 5, 3000, 24, 'scheduled'::text from pg_temp.game('game') $$, 'their team gets the same match');
select is(pg_temp.venue('theirs'), 'Campo do Bairro · Rua A, Lisboa', 'at the same pitch');
select is(pg_temp.told('theirs', 'event_created'), 'Eva Gil', 'their players are told');
select is(pg_temp.told('game', 'match_accepted'), 'Ana Bruno', 'and so are the captain and the admin who challenged');
select is(pg_temp.accept('game', 'away'), pg_temp.id('theirs'), 'accepting again just opens it');
select is((select count(*)::int from public.events), 1, 'without making another');
select is(pg_temp.seen('theirs'), '{"opponent": "Quintas FC", "linked": true, "city": "Lisboa", "captain": "Bruno", "going": 1}'::jsonb,
  'each team sees the other''s name, city, captain and how many are going');
select pg_temp.act_as(3);
select is(pg_temp.seen('game'), '{"opponent": "Os Outros", "linked": true, "city": "Porto", "captain": "Fábio", "going": 0}'::jsonb, 'whoever is in it');
select pg_temp.act_as(8);
select is(public.challenge_preview(pg_temp.code('game')), '{"state": "taken"}'::jsonb, 'the link says nothing more to anyone else');
select throws_ok($$ select public.accept_challenge(pg_temp.code('game'), pg_temp.id('third'), '') $$, 'P0001', 'challenge_taken', 'and a third team is too late');
select pg_temp.act_as(6);
select is(public.challenge_preview(pg_temp.code('game')), jsonb_build_object('state', 'taken', 'event_id', pg_temp.id('theirs')), 'while the two teams are taken to their own game');

-- ---------- each team keeps its own list ----------
select lives_ok($$ select public.add_guest(pg_temp.id('theirs'), 'Zé') $$, 'they bring guests on their side');
select lives_ok($$ select public.set_rsvp(pg_temp.id('theirs'), 'not_going') $$, 'and answer there');
select pg_temp.act_as(1);
select is((pg_temp.seen('game') ->> 'going')::int, 1, 'the number going counts their guests');
select is_empty($$ select 1 from public.events where id = pg_temp.id('theirs') $$, 'but their game can''t be read');
select is_empty($$ select 1 from public.rsvps where event_id = pg_temp.id('theirs') $$, 'nor who answered what');
select is_empty($$ select 1 from public.event_guests where event_id = pg_temp.id('theirs') $$, 'nor who they bring');
select is_empty($$ select 1 from public.venues where team_id = pg_temp.id('away') $$, 'nor their pitches');
select is_empty($$ select 1 from public.teams where id = pg_temp.id('away') $$, 'nor their team');
select is_empty($$ select 1 from public.profiles where id in (pg_temp.uid(5), pg_temp.uid(6), pg_temp.uid(7)) $$, 'nor their people');
select throws_ok($$ select public.set_rsvp(pg_temp.id('theirs'), 'going') $$, 'P0001', 'game_not_found', 'and nobody answers on the other side');
select throws_ok($$ select pg_temp.edit('theirs', 6, '20:00') $$, '42501', 'not_staff', 'or changes it');
select throws_ok($$ select public.set_event_cancelled(pg_temp.id('theirs'), true) $$, '42501', 'not_staff', 'or cancels it');
select throws_ok($$ select public.answer_match_change(pg_temp.id('theirs'), gen_random_uuid(), true) $$, '42501', 'not_staff', 'or answers for them');

-- ---------- changing it once both have it ----------
select pg_temp.clear();
select is(pg_temp.edit('game', 6, '20:00', cost => 4000, minimum => 7), 'saved', 'the price and the minimum are each team''s own');
select results_eq($$ select cost_cents, min_players::int from pg_temp.game('game') union all select cost_cents, min_players::int from pg_temp.game('theirs') $$,
  $$ values (4000, 7), (3000, 5) $$, 'and the other side stays as it was');
select throws_ok($$ select public.update_event(pg_temp.id('game'), pg_temp.day(7), '20:00', 60, 'Campo do Bairro', 'Rua A, Lisboa', 5, 2500, 24, 'one') $$, 'P0001', 'match_linked',
  'an app that isn''t up to date can''t move it alone to another day');
select throws_ok($$ select public.update_event(pg_temp.id('game'), pg_temp.day(6), '20:00', 90, 'Campo do Bairro', 'Rua A, Lisboa', 5, 2500, 24, 'one') $$, 'P0001', 'match_linked', 'or another duration');
select throws_ok($$ select public.update_event(pg_temp.id('game'), pg_temp.day(6), '20:00', 60, 'Campo Novo', '', 5, 2500, 24, 'one') $$, 'P0001', 'match_linked', 'or another pitch');
select lives_ok($$ select public.update_event(pg_temp.id('game'), pg_temp.day(6), '20:00', 60, 'campo do bairro ', 'Rua A, Lisboa', 5, 2500, 24, 'one') $$, 'but it can still change the rest');

select is(pg_temp.edit('game', 7, '21:30', 'Campo Novo', 'Rua B, Lisboa'), 'proposed', 'another day, time and pitch are proposed');
select results_eq($$ select starts_at from pg_temp.game('game') union all select starts_at from pg_temp.game('theirs') $$,
  $$ values (pg_temp.at(6, '20:00')), (pg_temp.at(6, '20:00')) $$, 'and nothing moves yet');
select is_empty($$ select 1 from public.venues where name = 'Campo Novo' $$, 'not even the list of pitches');
select is(pg_temp.told('theirs', 'match_change_proposed'), 'Eva Fábio', 'the other captain and admin are told');
select is(pg_temp.payload('theirs', 'match_change_proposed') -> 'new_venue', '"Campo Novo"', 'and what it would be');
select is(pg_temp.told('game', 'match_change_proposed'), '', 'and nobody in the team that asked');
select is(pg_temp.seen('game') -> 'change' ->> 'mine', 'true', 'whoever asked sees it waiting');
select pg_temp.sent();
select is(pg_temp.edit('game', 7, '21:30', 'Campo Novo', 'Rua B, Lisboa'), 'proposed', 'asking for the same again');
select is(pg_temp.alerts(), 2, 'tells nobody twice');
select throws_ok($$ select public.answer_match_change(pg_temp.id('game'), pg_temp.change_id('game'), true) $$, 'P0001', 'match_changed', 'nobody says yes to their own proposal');
select pg_temp.act_as(3);
select ok(not pg_temp.seen('game') ? 'change', 'a plain member doesn''t see it');
select pg_temp.act_as(7);
select throws_ok($$ select public.answer_match_change(pg_temp.id('theirs'), gen_random_uuid(), true) $$, '42501', 'not_staff', 'and can''t answer it');
select pg_temp.act_as(6);
select is(pg_temp.seen('theirs') -> 'change' ->> 'mine', 'false', 'the other captain sees what is asked');
select throws_ok($$ select public.withdraw_match_change(pg_temp.id('theirs')) $$, 'P0001', 'match_changed', 'and can''t take it back for them');
select set_config('test.old', pg_temp.change_id('theirs')::text, true);
select pg_temp.act_as(1);
select is(pg_temp.edit('game', 7, '22:00'), 'proposed', 'a new proposal takes the place of the last');
select pg_temp.act_as(6);
select throws_ok($$ select public.answer_match_change(pg_temp.id('theirs'), pg_temp.id('old'), true) $$, 'P0001', 'match_changed', 'so a yes to the old one doesn''t count');
select is(pg_temp.seen('theirs') -> 'change' -> 'venue', 'null'::jsonb, 'this one keeps the pitch');
select is(pg_temp.told('theirs', 'match_change_proposed'), 'Eva Eva Fábio Fábio', 'with an alert of its own, because the first had gone out');
select pg_temp.act_as(1);
select is(pg_temp.edit('game', 7, '22:30'), 'proposed', 'and another one');
select is(pg_temp.told('theirs', 'match_change_proposed'), 'Eva Eva Fábio Fábio', 'takes the place of the alert that was still waiting');
select pg_temp.act_as(6);
select pg_temp.clear();
select lives_ok($$ select public.answer_match_change(pg_temp.id('theirs'), pg_temp.change_id('theirs'), false) $$, 'the other captain says no');
select is(pg_temp.told('game', 'match_change_declined'), 'Ana Bruno', 'and whoever asked is told');
select ok(not pg_temp.seen('theirs') ? 'change', 'nothing is waiting any more');
select is((pg_temp.game('game')).starts_at, pg_temp.at(6, '20:00'), 'and the match is as it was');

-- Now the other way round, and with a yes.
select is(pg_temp.edit('theirs', 8, '19:00', 'Pavilhão', 'Rua C, Porto'), 'proposed', 'the team that accepted can propose too');
select pg_temp.act_as(1);
select pg_temp.clear();
select lives_ok($$ select public.answer_match_change(pg_temp.id('game'), pg_temp.change_id('game'), true) $$, 'and the one that challenged says yes');
select results_eq($$ select starts_at, ends_at - starts_at, rsvp_deadline from pg_temp.game('game') union all select starts_at, ends_at - starts_at, rsvp_deadline from pg_temp.game('theirs') $$,
  $$ select pg_temp.at(8, '19:00'), interval '1 hour', pg_temp.at(7, '19:00') from generate_series(1, 2) $$, 'both games move, with their deadlines');
select is(pg_temp.venue('game') || ' / ' || pg_temp.venue('theirs'), 'Pavilhão · Rua C, Porto / Pavilhão · Rua C, Porto', 'to the same pitch');
select is(pg_temp.told('game', 'event_changed') || ' / ' || pg_temp.told('theirs', 'event_changed'), 'Bruno Carla / Eva Fábio Gil', 'and both teams are told, except whoever said yes');
select is((select status from public.rsvps where event_id = pg_temp.id('game') and user_id = pg_temp.uid(3)), 'going', 'answers stay');
select is(pg_temp.edit('game', 9, '19:00', 'Pavilhão', 'Rua C, Porto'), 'proposed', 'a proposal can also');
select lives_ok($$ select public.withdraw_match_change(pg_temp.id('game')) $$, 'be taken back');
select ok(not pg_temp.seen('game') ? 'change', 'and then nothing is waiting');
select is(pg_temp.told('theirs', 'match_change_proposed'), '', 'nor on its way to anyone');
select lives_ok($$ select public.withdraw_match_change(pg_temp.id('game')) $$, 'taking it back twice is fine');

-- ---------- calling it off ----------
select pg_temp.edit('game', 9, '19:00', 'Pavilhão', 'Rua C, Porto');
select pg_temp.act_as(6);
select pg_temp.sent(), pg_temp.clear();
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('theirs'), true) $$, 'either team can cancel');
select is((pg_temp.game('game')).status || ' ' || (pg_temp.game('theirs')).status, 'cancelled cancelled', 'and it''s off for both');
select is(pg_temp.told('game', 'event_cancelled') || ' / ' || pg_temp.told('theirs', 'event_cancelled'), 'Ana Bruno Carla / Eva Gil', 'both teams are told');
select is(pg_temp.payload('game', 'event_cancelled') ->> 'by_opponent', 'true', 'one hears that the other did it');
select is(pg_temp.payload('theirs', 'event_cancelled') ->> 'by_opponent', null, 'and the other doesn''t');
select is(pg_temp.seen('theirs') ->> 'cancelled_by_opponent', 'false', 'the screen says so too');
select pg_temp.act_as(1);
select is(pg_temp.seen('game') - 'city' - 'captain', '{"opponent": "Os Outros", "linked": true, "cancelled_by_opponent": true}'::jsonb, 'without how many were going, or the open proposal');
select throws_ok($$ select public.set_event_cancelled(pg_temp.id('game'), false) $$, 'P0001', 'match_cancelled', 'nobody puts it back on alone');
select throws_ok($$ select pg_temp.edit('game', 9, '19:00') $$, 'P0001', 'game_cancelled', 'or changes it');
select pg_temp.act_as(2);
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('game'), true) $$, 'cancelling it again changes nothing');

select pg_temp.keep('alone', pg_temp.challenge(4, 'Vizinhos'));
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('alone'), true) $$, 'a match nobody accepted can be cancelled');
select pg_temp.act_as(6);
select is(public.challenge_preview(pg_temp.code('alone')), '{"state": "cancelled"}'::jsonb, 'the link says it''s off');
select throws_ok($$ select public.accept_challenge(pg_temp.code('alone'), pg_temp.id('away'), '') $$, 'P0001', 'challenge_cancelled', 'and it can''t be accepted');
select pg_temp.act_as(2);
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('alone'), false) $$, 'and it can be put back on, like any game');

-- ---------- a team they've already played ----------
select results_eq($$ select id, name, city from public.past_opponents(pg_temp.id('home')) $$, $$ values (pg_temp.id('away'), 'Os Outros', 'Porto') $$, 'teams already played come in a list');
select pg_temp.act_as(3);
select is_empty($$ select * from public.past_opponents(pg_temp.id('home')) $$, 'only for the captain and the admin');
select pg_temp.act_as(6);
select results_eq($$ select name from public.past_opponents(pg_temp.id('away')) $$, $$ values ('Quintas FC') $$, 'on both sides');
select pg_temp.act_as(8);
select throws_ok($$ select pg_temp.challenge(5, 'Os Outros', pg_temp.id('away'), team => 'third') $$, 'P0001', 'bad_opponent', 'nobody can bother a team they never played');
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.challenge(5, 'Nós', pg_temp.id('home')) $$, 'P0001', 'bad_opponent', 'or challenge themselves');
select pg_temp.clear();
select lives_ok($$ select pg_temp.keep('again', pg_temp.challenge(10, 'outro nome', pg_temp.id('away'))) $$, 'a team from the list is challenged directly');
select is(pg_temp.seen('again') ->> 'opponent', 'Os Outros', 'under its own name');
select is(pg_temp.challenged('again'), 'Eva Fábio', 'its captain and admin are told');
select is_empty($$ select * from public.my_challenges() $$, 'whoever challenged has nothing to answer');
select pg_temp.act_as(7);
select is_empty($$ select * from public.my_challenges() $$, 'nor does a plain member');
select pg_temp.act_as(5);
select results_eq($$ select code, team, opponent, starts_at, venue from public.my_challenges() $$,
  $$ values (pg_temp.code('again'), 'Os Outros', 'Quintas FC', pg_temp.at(10, '21:00'), 'Campo do Bairro') $$, 'and it''s on their screen');
select is((select payload from public.notifications where type = 'match_challenged') - 'starts_at' - 'code',
  '{"team": "Os Outros", "opponent": "Quintas FC", "kind": "game", "venue": "Campo do Bairro"}'::jsonb, 'the alert says who and where');
select is((select event_id from public.notifications where type = 'match_challenged'), null, 'without pointing to a game they can''t open');
select lives_ok($$ select public.read_challenge_notifications(pg_temp.code('again')) $$, 'opening it');
select isnt((select read_at from public.notifications where type = 'match_challenged'), null, 'marks the alert as read');
select is(public.challenge_preview(pg_temp.code('again')) -> 'teams' -> 0 ->> 'invited', 'true', 'the link knows it''s for them');
select pg_temp.act_as(8);
select throws_ok($$ select public.decline_challenge(pg_temp.code('again'), pg_temp.id('third')) $$, 'P0001', 'challenge_not_found', 'nobody else can refuse it');
select pg_temp.act_as(5);
select lives_ok($$ select public.decline_challenge(pg_temp.code('again'), pg_temp.id('away')) $$, 'they refuse');
select is(pg_temp.told('again', 'match_declined'), 'Ana Bruno', 'and whoever challenged is told');
select is_empty($$ select * from public.my_challenges() $$, 'it leaves their screen');
select pg_temp.act_as(2);
select is(pg_temp.seen('again') ->> 'declined', 'true', 'and the captain sees it was refused');
select is(pg_temp.edit('again', 10, '21:00', opponent => 'Domingueiros'), 'saved', 'the match can go to someone else');
select is(pg_temp.seen('again') - 'code' - 'city' - 'captain', '{"opponent": "Domingueiros", "linked": false, "invited": null, "declined": false}'::jsonb, 'with another name');
select is(pg_temp.edit('again', 10, '21:00', opponent => 'Os Outros', opponent_id => pg_temp.id('away')), 'saved', 'or back to them');
select is(pg_temp.challenged('again'), 'Eva Fábio', 'who are asked again');
select is(pg_temp.edit('again', 10, '20:30', opponent => 'Os Outros', opponent_id => pg_temp.id('away')), 'saved', 'another change');
select is(pg_temp.challenged('again'), 'Eva Fábio', 'doesn''t ask them twice');
select is(pg_temp.edit('again', 10, '20:30', opponent => 'Os Outros'), 'saved', 'nor does the same name, from an app that doesn''t say which team');
select isnt(pg_temp.seen('again') ->> 'invited', null, 'forget who was asked');
select lives_ok($$ select pg_temp.challenge(n, 'Os Outros', pg_temp.id('away')) from generate_series(11, 12) n $$, 'three can wait for an answer');
select throws_ok($$ select pg_temp.challenge(13, 'Os Outros', pg_temp.id('away')) $$, 'P0001', 'too_many_challenges', 'but not four');
select pg_temp.act_as(5);
select lives_ok($$ select pg_temp.keep('again2', pg_temp.accept('again', 'away')) $$, 'and they accept');
select is((select count(*)::int from public.my_challenges()), 2, 'so it leaves their screen');

-- ---------- pitches ----------
select pg_temp.act_as(5);
select lives_ok($$ select public.create_event(pg_temp.id('away'), 'game', pg_temp.day(2), '20:00', 60, 'Campo 1', 'Rua do Porto', 5, 0, 24, false) $$, 'they have a pitch called Campo 1');
select pg_temp.act_as(1);
select pg_temp.keep('c1', pg_temp.challenge(14, 'Os Outros', venue => 'Campo 1', address => 'Rua de Lisboa'));
select public.set_pitch_location((pg_temp.game('c1')).venue_id, 38.72, -9.14);
select pg_temp.act_as(5);
select pg_temp.keep('c1b', pg_temp.accept('c1', 'away'));
select is(pg_temp.venue('c1b'), 'Campo 1 (Quintas FC) · Rua de Lisboa', 'another pitch with the same name comes with its owner''s');
select is((select address from public.venues where name = 'Campo 1'), 'Rua do Porto', 'and theirs stays where it is');
select is((select lat from public.venues where name = 'Campo 1 (Quintas FC)'), 38.72, 'the mark on the map comes too');
select is(pg_temp.edit('c1b', 15, '21:00', 'Campo 1 (Quintas FC)', 'Rua de Lisboa'), 'proposed', 'proposing only another day');
select pg_temp.act_as(1);
select pg_temp.clear();
select public.answer_match_change(pg_temp.id('c1'), pg_temp.change_id('c1'), true);
select is(pg_temp.venue('c1'), 'Campo 1 · Rua de Lisboa', 'leaves each team''s pitch alone');
select is(pg_temp.payload('c1', 'event_changed') ->> 'was_venue', pg_temp.payload('c1', 'event_changed') ->> 'venue', 'and nobody hears about another pitch');
select pg_temp.keep('c2', pg_temp.challenge(16, 'Os Outros', venue => 'campo do bairro', address => ''));
select pg_temp.act_as(5);
select pg_temp.keep('c2b', pg_temp.accept('c2', 'away'));
select is(pg_temp.venue('c2b'), 'Campo do Bairro · Rua A, Lisboa', 'a pitch without an address doesn''t erase the one they had');

-- ---------- what the sender leaves out ----------
select pg_temp.act_as(1);
select pg_temp.clear();
select pg_temp.edit('c2', 17, '21:00', 'Campo do Bairro', 'Rua A, Lisboa');
select is(pg_temp.told('c2b', 'match_change_proposed'), 'Eva Fábio', 'a proposal waits to be sent');
reset role;
select is(pg_temp.claimed(), 'match_change_proposed', 'and it goes out');
select pg_temp.clear();
-- At night they wait for the morning, and by then it may be answered.
select pg_temp.time_is(0, '23:30');
select pg_temp.act_as(2);
select pg_temp.edit('c2', 18, '21:00', 'Campo do Bairro', 'Rua A, Lisboa');
reset role;
select is((select count(*)::int from private.notification_queue where send_after = pg_temp.at(1, '09:00')), 2, 'at night a proposal waits for the morning');
update private.matches set proposal_id = null, proposed_by_home = null, proposed_starts_at = null, proposed_ends_at = null,
  proposed_venue = null, proposed_address = null where id = (pg_temp.game('c2')).match_id;
select pg_temp.time_is(1, '09:01');
select is(pg_temp.claimed(), '', 'and isn''t sent if there''s nothing left to answer');
select pg_temp.clear();
select pg_temp.time_is(0, '12:00');
select pg_temp.time_is(0, '23:30');
select pg_temp.act_as(5);
select public.decline_challenge(code, pg_temp.id('away')) from public.my_challenges();
select pg_temp.clear();
select pg_temp.act_as(2);
select pg_temp.keep('night', pg_temp.challenge(20, 'Os Outros', pg_temp.id('away')));
select is(pg_temp.challenged('night'), 'Eva Fábio', 'a challenge at night');
select public.set_event_cancelled(pg_temp.id('night'), true);
reset role;
select pg_temp.time_is(1, '09:01');
select is(pg_temp.claimed(), '', 'isn''t sent if it was called off before the morning');
select pg_temp.time_is(0, '23:30');
select pg_temp.act_as(2);
select pg_temp.keep('night', pg_temp.challenge(20, 'Os Outros', pg_temp.id('away')));
select is(pg_temp.edit('night', 20, '19:30', opponent => 'Os Outros', opponent_id => pg_temp.id('away')), 'saved', 'a change before the morning');
reset role;
select pg_temp.time_is(1, '09:01');
select is(pg_temp.claimed(), 'event_created match_challenged', 'goes with the challenge');
select is((select (payload ->> 'starts_at')::timestamptz from public.notifications where type = 'match_challenged' limit 1), pg_temp.at(20, '19:30'), 'already with the new time');
select pg_temp.time_is(0, '12:00');

-- ---------- the same person on both sides ----------
select pg_temp.act_as(1);
select pg_temp.keep('mine2', public.create_team('Ana e Amigos', 'Lisboa'));
select pg_temp.clear();
select pg_temp.keep('self', pg_temp.challenge(21, 'Ana e Amigos'));
select lives_ok($$ select pg_temp.keep('self2', pg_temp.accept('self', 'mine2')) $$, 'someone who runs two teams can play one against the other');
select is(pg_temp.told('self', 'match_accepted'), 'Bruno', 'without being told what they just did');
select lives_ok($$ select public.set_rsvp(pg_temp.id('self'), 'going'), public.set_rsvp(pg_temp.id('self2'), 'not_going') $$, 'with an answer in each');
select is((pg_temp.seen('self') ->> 'going')::int || ' ' || (pg_temp.seen('self2') ->> 'going')::int, '0 1', 'counted apart');

-- ---------- a team that is deleted ----------
select pg_temp.clear();
select lives_ok($$ select public.leave_team(pg_temp.id('mine2')) $$, 'closing a team');
select is(pg_temp.seen('self') - 'code', '{"opponent": "Ana e Amigos", "linked": false, "city": null, "captain": null, "invited": null, "declined": false}'::jsonb, 'leaves the match as against a team that isn''t here');
select is((pg_temp.game('self')).status, 'scheduled', 'still on');
select is(pg_temp.told('self', 'match_left'), 'Bruno', 'and the captain is told');
select pg_temp.act_as(8);
select lives_ok($$ select pg_temp.keep('self3', pg_temp.accept('self', 'third')) $$, 'another team can take the place');
select is(pg_temp.seen('self3') ->> 'opponent', 'Quintas FC', 'against the one that stayed');
select pg_temp.keep('last', pg_temp.challenge(22, 'Ninguém', team => 'third'));
select set_config('test.before', pg_temp.matches()::text, true);
select lives_ok($$ select public.leave_team(pg_temp.id('third')) $$, 'a team that leaves with a match nobody accepted');
select is(pg_temp.matches(), current_setting('test.before')::int - 1, 'takes only that one with it');

-- The one that challenged can be the one that leaves.
select pg_temp.act_as(8);
select pg_temp.keep('third', public.create_team('Domingueiros', 'Braga'));
select pg_temp.keep('gone', pg_temp.challenge(23, 'Os Outros', team => 'third'));
select pg_temp.act_as(5);
select pg_temp.keep('stays', pg_temp.accept('gone', 'away'));
select pg_temp.act_as(8);
select public.leave_team(pg_temp.id('third'));
select pg_temp.act_as(5);
select is(pg_temp.seen('stays') ->> 'opponent', 'Domingueiros', 'then the team that accepted keeps the match');
select is(pg_temp.edit('stays', 23, '20:00', opponent => 'Vizinhos'), 'saved', 'and can change it');
select is(pg_temp.seen('stays') ->> 'opponent', 'Vizinhos', 'and say who it''s against now');
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.keep('stays2', pg_temp.accept('stays', 'home')) $$, 'and someone else can accept');
select is(pg_temp.seen('stays2') ->> 'opponent', 'Os Outros', 'against them');

-- ---------- accepting on the day ----------
select pg_temp.act_as(1);
select pg_temp.keep('today', pg_temp.challenge(25));
reset role;
update public.events set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours', rsvp_deadline = now() + interval '3 hours' where id = pg_temp.id('today');
select pg_temp.act_as(5);
select pg_temp.keep('today2', pg_temp.accept('today', 'away'));
select is((pg_temp.game('today2')).rsvp_deadline, now() + interval '3 hours', 'a match accepted on the day is open for answers until it starts');
select public.set_rsvp(pg_temp.id('today2'), 'going');
select is((select late from public.rsvps where event_id = pg_temp.id('today2')), false, 'so nobody is late');

-- ---------- a paused team ----------
reset role;
update private.billing set launch_at = now() - interval '60 days';
update public.teams set trial_ends_at = now() - interval '30 days';
insert into private.team_billing (team_id, free) values (pg_temp.id('home'), true) on conflict (team_id) do update set free = true;
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.challenge(5, team => 'away') $$, 'P0001', 'team_paused', 'a paused team can''t challenge');
select pg_temp.act_as(1);
select pg_temp.keep('p', pg_temp.challenge(24));
select pg_temp.act_as(5);
select throws_ok($$ select pg_temp.accept('p', 'away') $$, 'P0001', 'team_paused', 'or accept');
select lives_ok($$ select public.set_event_cancelled(pg_temp.id('stays'), true) $$, 'but it can cancel');
select pg_temp.act_as(1);
select is(pg_temp.edit('c2', 19, '21:00', 'Campo do Bairro', 'Rua A, Lisboa'), 'proposed', 'the other team can still propose');
select pg_temp.act_as(5);
select throws_ok($$ select public.answer_match_change(pg_temp.id('c2b'), pg_temp.change_id('c2b'), true) $$, 'P0001', 'team_paused', 'and a paused one can''t say yes');
reset role;
insert into private.team_billing (team_id, free) values (pg_temp.id('away'), true) on conflict (team_id) do update set free = true;
update private.team_billing set free = false where team_id = pg_temp.id('home');
select pg_temp.act_as(5);
select throws_ok($$ select public.answer_match_change(pg_temp.id('c2b'), pg_temp.change_id('c2b'), true) $$, 'P0001', 'opponent_unavailable', 'when it''s the other team that is paused, it''s said another way');
select throws_ok($$ select pg_temp.accept('p', 'away') $$, 'P0001', 'opponent_unavailable', 'also for a challenge');

reset role;
select * from finish();
rollback;
