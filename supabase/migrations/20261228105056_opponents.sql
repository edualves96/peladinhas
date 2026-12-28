-- M12: finding an opponent (docs/MATCHES.md, part 3). "Encontrar jogador", for teams.
--
-- What must hold, whatever the app asks for:
-- - nobody can read where a team usually is. As with players, only an area of about 1 km is kept, a search answers in
--   three bands, and the places someone can search around are limited;
-- - a phone number is only for the other team's captain and admin, from when the match is accepted until the day after;
-- - before a team accepts, neither side sees anyone's name.
-- Everything here goes by private.clock(), so the tests can set the time.

-- ---------- tables ----------

create table private.open_teams (
  team_id uuid primary key references public.teams (id) on delete cascade,
  area_label text check (char_length(btrim(area_label)) between 2 and 60),
  -- Two decimals are about 1 km, and the columns have no room for more.
  lat numeric(4, 2) check (lat between -90 and 90),
  lon numeric(5, 2) check (lon between -180 and 180),
  level text check (level in ('casual', 'medium', 'competitive')),
  -- When its captain or admin last said everyone in it is 18 or older.
  adult_at timestamptz,
  open boolean not null default false,
  max_distance_km smallint not null default 10 check (max_distance_km in (5, 10, 20)),
  -- 0 = Monday.
  available_days smallint[] not null default '{0,1,2,3,4,5,6}'
    check (available_days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(available_days) > 0),
  constraint open_teams_whole_area check (num_nulls(area_label, lat, lon) in (0, 3)),
  constraint open_teams_ready check (not open or num_nulls(lat, level, adult_at) = 0)
);
comment on table private.open_teams is '"Aberta a desafios": roughly where a team plays, its level and when it can. A team that only looks for others has just a level.';
create index open_teams_open_idx on private.open_teams (lat) where open;

create table private.match_invites (
  match_id uuid not null references private.matches (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  -- withdrawn: whoever challenged took it back, so this team can't accept. taken: another one accepted first.
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'taken')),
  -- Found by a search, and not picked from the teams already played, so the two don't know each other yet.
  by_search boolean not null,
  created_at timestamptz not null,
  primary key (match_id, team_id)
);
comment on table private.match_invites is 'The teams challenged to a match nobody has accepted yet, and what became of it.';
create index match_invites_team_idx on private.match_invites (team_id);

create table private.blocked_teams (
  team_id uuid not null references public.teams (id) on delete cascade,
  blocked_team_id uuid not null references public.teams (id) on delete cascade,
  created_at timestamptz not null,
  primary key (team_id, blocked_team_id),
  check (team_id <> blocked_team_id)
);
comment on table private.blocked_teams is '"Não receber desafios desta equipa". The other team is never told.';
create index blocked_teams_blocked_idx on private.blocked_teams (blocked_team_id);

create table private.staff_phones (
  team_id uuid not null,
  user_id uuid not null,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  primary key (team_id, user_id),
  -- It goes with whoever leaves the team, and with the account.
  foreign key (team_id, user_id) references public.team_members (team_id, user_id) on delete cascade
);
comment on table private.staff_phones is 'A number the captain or the admin chose to share with teams they have a match with.';

alter table private.open_teams enable row level security;
alter table private.match_invites enable row level security;
alter table private.blocked_teams enable row level security;
alter table private.staff_phones enable row level security;

-- Until now a match remembered one challenged team. Who had said no was never kept, so only the ones waiting move.
insert into private.match_invites (match_id, team_id, status, by_search, created_at)
  select id, invited_team_id, 'pending', false, created_at from private.matches where invited_team_id is not null;
alter table private.matches
  drop column invited_team_id,
  drop column declined,
  -- Null while the opponent isn't known: "adversário por definir".
  alter column home_name drop not null,
  alter column away_name drop not null,
  add constraint matches_one_name check (num_nulls(home_name, away_name) < 2);

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed',
    'sides_confirmed', 'sides_outdated',
    'plan_trial_ending', 'plan_ending', 'plan_paused', 'plan_requested', 'plan_activated',
    'match_challenged', 'match_accepted', 'match_declined', 'match_change_proposed', 'match_change_declined', 'match_left', 'challenge_taken',
    'result_missing', 'result_written', 'result_disputed', 'result_confirmed'));

-- ---------- small pieces ----------

create function private.opponent_band(p_km double precision)
returns integer
language sql immutable set search_path = ''
as $$ select case when p_km < 5 then 5 when p_km < 10 then 10 else 20 end $$;

/* Either one doesn't want to hear from the other. */
create function private.is_blocked(p_team_id uuid, p_other_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.blocked_teams
    where (team_id = p_team_id and blocked_team_id = p_other_id) or (team_id = p_other_id and blocked_team_id = p_team_id));
$$;

/* Matches a team has played against another one on 5aside. One against a name somebody typed doesn't count. */
create function private.matches_played(p_team_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.events e
  where e.team_id = p_team_id and e.match_id is not null and e.status = 'scheduled' and e.ends_at <= private.clock()
    and exists (select 1 from public.events o where o.match_id = e.match_id and o.id <> e.id);
$$;

/* Anyone can make a team and put its pitch anywhere, so this counts the places someone looks around, for players and
   for teams together: 5 a week, which is plenty for real games. */
create function private.count_search(p_venue_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_venue public.venues;
begin
  select * into strict v_venue from public.venues where id = p_venue_id;
  if v_venue.lat is null then
    raise exception 'pitch_not_marked' using errcode = 'P0001';
  end if;
  delete from private.player_searches where user_id = v_user and searched_at <= v_now - interval '7 days';
  insert into private.player_searches (user_id, lat, lon, searched_at) values (v_user, v_venue.lat, v_venue.lon, v_now)
    on conflict (user_id, lat, lon) do update set searched_at = excluded.searched_at;
  if (select count(*) from private.player_searches where user_id = v_user) > 5 then
    raise exception 'too_many_searches' using errcode = 'P0001';
  end if;
end;
$$;

/* As in M6. A coming game that needs players, for a member to look for more. */
create or replace function private.lock_event_to_fill(p_event_id uuid)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_member(p_event_id);
begin
  if v_event.starts_at <= private.clock() then
    raise exception 'game_started' using errcode = 'P0001';
  end if;
  if private.players_going(v_event.id) >= v_event.min_players then
    raise exception 'game_complete' using errcode = 'P0001';
  end if;
  perform private.count_search(v_event.venue_id);
  return v_event;
end;
$$;

-- ---------- "Aberta a desafios" ----------

/* Everything on Equipa → Desafios. Only its captain and admin, and each sees only their own number. */
create function private.open_team_settings(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  if not private.is_staff(p_team_id, v_user) then
    raise exception 'not_staff' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('team', t.name, 'area', o.area_label, 'lat', o.lat, 'lon', o.lon, 'level', o.level, 'adult', o.adult_at is not null,
      'open', coalesce(o.open, false), 'max_km', coalesce(o.max_distance_km, 10), 'days', coalesce(o.available_days, '{0,1,2,3,4,5,6}'),
      'phone', (select phone from private.staff_phones where team_id = t.id and user_id = v_user),
      'blocked', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by b.created_at desc), '[]')
        from private.blocked_teams b join public.teams x on x.id = b.blocked_team_id where b.team_id = t.id))
    from public.teams t left join private.open_teams o on o.team_id = t.id
    where t.id = p_team_id);
end;
$$;

create function private.save_open_area(p_team_id uuid, p_area text, p_lat numeric, p_lon numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_team_as_staff(p_team_id);
  insert into private.open_teams (team_id, area_label, lat, lon) values (p_team_id, btrim(p_area), p_lat, p_lon)
    on conflict (team_id) do update set area_label = excluded.area_label, lat = excluded.lat, lon = excluded.lon;
end;
$$;

/* p_adult: they've just said everyone in the team is 18 or older. It's asked every time it's switched on, because the
   team may have changed, and once to a team that only looks for others. */
create function private.save_open_team(p_team_id uuid, p_open boolean, p_level text, p_max_distance_km integer, p_days integer[], p_adult boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place private.open_teams;
begin
  perform private.lock_team_as_staff(p_team_id);
  insert into private.open_teams (team_id) values (p_team_id) on conflict do nothing;
  select * into strict v_place from private.open_teams where team_id = p_team_id for update;
  if p_open and v_place.lat is null then
    raise exception 'no_area' using errcode = 'P0001';
  elsif p_open and not v_place.open and not coalesce(p_adult, false) then
    raise exception 'adults_only' using errcode = 'P0001';
  end if;
  update private.open_teams set open = p_open, level = p_level, max_distance_km = p_max_distance_km,
      available_days = array(select distinct d from unnest(p_days) d order by d),
      adult_at = case when p_adult then private.clock() else adult_at end
    where team_id = p_team_id;
end;
$$;

/* "Apagar a zona da equipa". */
create function private.forget_open_area(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_team_as_staff(p_team_id);
  update private.open_teams set open = false, area_label = null, lat = null, lon = null where team_id = p_team_id;
end;
$$;

-- ---------- phone numbers ----------

/* My own number, for one team I run. Null takes it away. */
create function private.save_staff_phone(p_team_id uuid, p_phone text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  perform private.lock_team_as_staff(p_team_id);
  if p_phone is null then
    delete from private.staff_phones where team_id = p_team_id and user_id = v_user;
  else
    insert into private.staff_phones (team_id, user_id, phone) values (p_team_id, v_user, p_phone)
      on conflict (team_id, user_id) do update set phone = excluded.phone;
  end if;
end;
$$;

/* Whoever stops being captain or admin takes their number with them. */
create function private.forget_staff_phone()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.staff_phones where team_id = new.id and user_id not in (new.captain_id, new.admin_id);
  return null;
end;
$$;

create trigger teams_forget_staff_phone after update of captain_id, admin_id on public.teams
  for each row execute function private.forget_staff_phone();

/* The other team's numbers, for my captain and admin, until the end of the day after the match. A cancelled match has none. */
create function private.match_contacts(p_event_id uuid)
returns table (name text, phone text)
language sql stable security definer set search_path = ''
as $$
  select p.display_name, c.phone
  from public.events e
  join public.events o on o.match_id = e.match_id and o.id <> e.id
  join public.teams t on t.id = o.team_id
  join private.staff_phones c on c.team_id = t.id and c.user_id in (t.captain_id, t.admin_id)
  join public.profiles p on p.id = c.user_id
  where e.id = p_event_id and e.status = 'scheduled' and private.is_staff(e.team_id, (select auth.uid()))
    and private.clock() < private.lisbon_time(private.lisbon_day(e.starts_at) + 2, '00:00')
  order by (c.user_id = t.captain_id) desc;
$$;

-- ---------- the teams challenged to a match ----------

/* What a challenged team is told. The host is whoever is looking for an opponent. */
create function private.challenge_payload(p_host public.events, p_team_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('team', i.name, 'opponent', t.name, 'kind', p_host.kind, 'starts_at', p_host.starts_at, 'venue', v.name, 'code', m.code)
  from private.matches m, public.teams i, public.teams t, public.venues v
  where m.id = p_host.match_id and i.id = p_team_id and t.id = p_host.team_id and v.id = p_host.venue_id;
$$;

create function private.tell_challenged(p_host public.events, p_teams uuid[])
returns void
language sql security definer set search_path = ''
as $$
  -- Asked again after saying no: one alert, not two.
  delete from public.notifications where match_id = p_host.match_id and team_id = any (p_teams) and type = 'match_challenged';
  with told as (
    insert into public.notifications (user_id, type, team_id, match_id, payload, created_at)
      select u, 'match_challenged', i, p_host.match_id, private.challenge_payload(p_host, i), private.clock()
      from unnest(p_teams) i cross join lateral unnest(private.staff_to_tell(i)) u
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, private.next_awake(private.clock()), p_host.starts_at from told;
$$;

/* These teams have nothing to answer any more, and can't accept. */
create function private.withdraw_invites(p_match_id uuid, p_teams uuid[])
returns void
language sql security definer set search_path = ''
as $$
  update private.match_invites set status = 'withdrawn' where match_id = p_match_id and team_id = any (p_teams) and status = 'pending';
  delete from public.notifications where match_id = p_match_id and team_id = any (p_teams) and type = 'match_challenged';
$$;

/* One team said yes. The others that were asked can't any more, and whoever already knew about the challenge is told. */
create function private.close_invites(p_host public.events, p_accepted uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
begin
  update private.match_invites set status = case when team_id = p_accepted then 'accepted' else 'taken' end
    where match_id = p_host.match_id and (status = 'pending' or team_id = p_accepted);
  with gone as (
    delete from public.notifications n
      where n.match_id = p_host.match_id and n.type = 'match_challenged' and n.team_id <> p_accepted
      returning n.user_id, n.team_id, n.read_at is not null or not exists (
        select 1 from private.notification_queue q where q.notification_id = n.id and q.done_at is null and q.leased_until is null) as knew
  ), told as (
    insert into public.notifications (user_id, type, team_id, match_id, payload, created_at)
      select g.user_id, 'challenge_taken', g.team_id, p_host.match_id, private.challenge_payload(p_host, g.team_id), v_now
      from gone g join private.match_invites i on i.match_id = p_host.match_id and i.team_id = g.team_id and i.status = 'taken'
      where g.knew and g.user_id is distinct from (select auth.uid())
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, private.next_awake(v_now), p_host.starts_at from told;
end;
$$;

/* A challenged team says no. It isn't final: with the link they can still change their mind. Whoever challenged only
   hears about it when there's nobody left to wait for. */
create function private.refuse_invite(p_match_id uuid, p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_host public.events;
begin
  update private.match_invites set status = 'declined' where match_id = p_match_id and team_id = p_team_id;
  delete from public.notifications where match_id = p_match_id and team_id = p_team_id and type = 'match_challenged' and read_at is null;
  select * into strict v_host from public.events where match_id = p_match_id;
  if v_host.status = 'scheduled' and v_host.starts_at > now()
    and not exists (select 1 from private.match_invites where match_id = p_match_id and status = 'pending') then
    perform private.notify(private.staff_to_tell(v_host.team_id), 'match_declined', v_host, private.next_awake(private.clock()), v_host.starts_at);
    perform private.wake_sender();
  end if;
end;
$$;

-- ---------- finding a team ----------

/* A coming match without an opponent, for its captain or admin to offer to other teams. */
create function private.lock_match_to_offer(p_event_id uuid)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event_id;
  if v_event.id is null or v_match.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  perform private.lock_team_as_staff(v_event.team_id);
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  elsif v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  elsif v_event.starts_at <= private.clock() then
    raise exception 'game_started' using errcode = 'P0001';
  elsif (private.other_event(v_event)).id is not null then
    raise exception 'challenge_taken' using errcode = 'P0001';
  elsif private.event_paused(v_event.team_id, v_event.starts_at) then
    raise exception 'team_paused' using errcode = 'P0001';
  elsif not exists (select 1 from private.open_teams where team_id = v_event.team_id and level is not null and adult_at is not null) then
    raise exception 'team_not_ready' using errcode = 'P0001';
  end if;
  perform private.count_search(v_event.venue_id);
  return v_event;
end;
$$;

/* Which teams can be challenged to this match, and in which band: up to 5, 10 or 20 km from the pitch. They're open, the
   pitch isn't further than they want to go, they can play on that weekday, aren't paused, don't have another game at that
   time, aren't waiting to answer or said no already, and neither one blocked the other. A team with 5 challenges to answer is left alone, and so is
   one with 3 from this same team. */
create function private.open_opponents(p_event public.events)
returns table (team_id uuid, name text, city text, level text, up_to_km integer)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.city, o.level, private.opponent_band(d.km)
  from public.venues v
  join private.open_teams o on o.open and o.lat between v.lat - 0.2 and v.lat + 0.2
  cross join lateral (select private.distance_km(v.lat, v.lon, o.lat, o.lon) as km) d
  join public.teams t on t.id = o.team_id
  cross join lateral (
    select count(*) as waiting, count(*) filter (where e.team_id = p_event.team_id) as ours
    from private.match_invites i join public.events e on e.match_id = i.match_id and e.status = 'scheduled' and e.starts_at > private.clock()
    where i.team_id = t.id and i.status = 'pending') c
  where v.id = p_event.venue_id and t.id <> p_event.team_id and d.km < o.max_distance_km
    and extract(isodow from p_event.starts_at at time zone 'Europe/Lisbon') - 1 = any (o.available_days)
    and c.waiting < 5 and c.ours < 3
    and (select auth.uid()) not in (t.admin_id, t.captain_id)
    and not private.is_blocked(t.id, p_event.team_id)
    and not exists (select 1 from private.match_invites i where i.match_id = p_event.match_id and i.team_id = t.id and i.status in ('pending', 'declined'))
    and not exists (select 1 from public.events e where e.team_id = t.id and e.status = 'scheduled' and e.starts_at < p_event.ends_at and e.ends_at > p_event.starts_at)
    and not private.event_paused(t.id, p_event.starts_at);
$$;

/* The nearest band first. Inside a band the order says nothing about who is nearer. */
create function private.find_opponents(p_event_id uuid)
returns table (id uuid, name text, city text, level text, matches integer, up_to_km integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_event public.events := private.lock_match_to_offer(p_event_id);
begin
  return query
    select o.team_id, o.name, o.city, o.level, private.matches_played(o.team_id), o.up_to_km
    from private.open_opponents(v_event) o
    order by o.up_to_km, 5 desc, o.name, o.team_id
    limit 50;
end;
$$;

/* "Desafiar": up to 5 teams waiting at a time. Only teams the search would show right now: the others are skipped. From
   here on the match is for whoever accepts first, so a name that was typed before goes away. Returns how many were asked. */
create function private.challenge_teams(p_event_id uuid, p_team_ids uuid[])
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_match_to_offer(p_event_id);
  v_room integer := 5 - (select count(*) from private.match_invites where match_id = v_event.match_id and status = 'pending');
  v_asked uuid[];
begin
  if v_room <= 0 then
    raise exception 'too_many_asked' using errcode = 'P0001';
  end if;
  with asked as (
    insert into private.match_invites as i (match_id, team_id, status, by_search, created_at)
      select v_event.match_id, o.team_id, 'pending', true, private.clock()
      from private.open_opponents(v_event) o
      where o.team_id = any (p_team_ids)
      order by o.up_to_km, o.name, o.team_id
      limit v_room
      on conflict (match_id, team_id) do update set status = 'pending', by_search = true, created_at = excluded.created_at
      returning i.team_id
  )
  select array_agg(team_id) into v_asked from asked;
  if v_asked is null then
    raise exception 'team_unavailable' using errcode = 'P0001';
  end if;
  update private.matches
    set home_name = case when home_team_id = v_event.team_id then home_name end,
      away_name = case when home_team_id = v_event.team_id then null else away_name end
    where id = v_event.match_id;
  perform private.tell_challenged(v_event, v_asked);
  perform private.wake_sender();
  return cardinality(v_asked);
end;
$$;

/* "Retirar": for whoever is waiting and would rather ask another team. */
create function private.withdraw_challenge(p_event_id uuid, p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
begin
  if exists (select 1 from private.match_invites where match_id = v_match.id and team_id = p_team_id and status = 'accepted') then
    raise exception 'match_changed' using errcode = 'P0001';
  end if;
  perform private.withdraw_invites(v_event.match_id, array[p_team_id]);
end;
$$;

/* "Não receber desafios desta equipa", from one of its challenges. Everything it has waiting is refused like any other. */
create function private.block_team(p_team_id uuid, p_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_other uuid := (select e.team_id from private.matches m join public.events e on e.match_id = m.id and e.team_id <> p_team_id
    where m.code = upper(btrim(p_code)) and exists (select 1 from private.match_invites i where i.match_id = m.id and i.team_id = p_team_id)
    order by e.created_at limit 1);
  v_match uuid;
begin
  perform 1 from private.matches where id in (select match_id from private.match_invites where team_id = p_team_id and status = 'pending')
    and v_other in (home_team_id, away_team_id) order by id for update;
  perform 1 from public.teams where id in (p_team_id, v_other) order by id for no key update;
  perform private.lock_team_as_staff(p_team_id);
  if v_other is null then
    raise exception 'challenge_not_found' using errcode = 'P0001';
  end if;
  insert into private.blocked_teams (team_id, blocked_team_id, created_at) values (p_team_id, v_other, private.clock()) on conflict do nothing;
  for v_match in
    select i.match_id from private.match_invites i join public.events e on e.match_id = i.match_id and e.team_id = v_other
    where i.team_id = p_team_id and i.status = 'pending' order by i.match_id
  loop
    perform private.refuse_invite(v_match, p_team_id);
  end loop;
end;
$$;

create function private.unblock_team(p_team_id uuid, p_blocked_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_team_as_staff(p_team_id);
  delete from private.blocked_teams where team_id = p_team_id and blocked_team_id = p_blocked_id;
end;
$$;

-- ---------- who a match is against ----------

/* Who a match nobody has accepted yet is against: a name, a team picked from the list, whose captain and admin are told,
   or nobody yet. The same one again changes nothing. Any other team that was asked has nothing to answer any more. */
create or replace function private.set_opponent(p_match_id uuid, p_team_id uuid, p_name text, p_opponent_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches;
  v_event public.events;
  v_name text := nullif(btrim(p_name), '');
  v_current text;
  v_asked boolean := false;
begin
  select * into strict v_match from private.matches where id = p_match_id for update;
  v_current := case when v_match.home_team_id = p_team_id then v_match.away_name else v_match.home_name end;
  if p_opponent_id is not null then
    -- Only teams that once said yes to this one, or the other way round. Strangers are challenged by challenge_teams().
    if p_opponent_id = p_team_id or private.is_blocked(p_opponent_id, p_team_id) or not exists (
      select 1 from private.matches m
      where (m.home_team_id = p_team_id and m.away_team_id = p_opponent_id) or (m.home_team_id = p_opponent_id and m.away_team_id = p_team_id)
    ) then
      raise exception 'bad_opponent' using errcode = 'P0001';
    end if;
    select name into strict v_name from public.teams where id = p_opponent_id;
    v_asked := exists (select 1 from private.match_invites where match_id = p_match_id and team_id = p_opponent_id and status = 'pending');
  end if;
  if v_name is not distinct from v_current and (p_opponent_id is null or v_asked) then
    return;
  end if;

  -- Writing the name of a team that was asked is no reason to take the challenge back from it.
  perform private.withdraw_invites(p_match_id, array(
    select i.team_id from private.match_invites i join public.teams t on t.id = i.team_id
    where i.match_id = p_match_id and i.status = 'pending'
      and case when p_opponent_id is null then lower(t.name) is distinct from lower(v_name) else t.id <> p_opponent_id end));
  update private.matches
    set home_name = case when home_team_id = p_team_id then home_name else v_name end,
      away_name = case when home_team_id = p_team_id then v_name else away_name end
    where id = p_match_id;
  if p_opponent_id is null or v_asked then
    return;
  end if;
  if (select count(*) from private.match_invites i join public.events e on e.match_id = i.match_id
      where i.team_id = p_opponent_id and i.status = 'pending' and e.team_id = p_team_id and e.status = 'scheduled' and e.starts_at > private.clock()) >= 3 then
    raise exception 'too_many_challenges' using errcode = 'P0001';
  end if;
  insert into private.match_invites (match_id, team_id, status, by_search, created_at) values (p_match_id, p_opponent_id, 'pending', false, private.clock())
    on conflict (match_id, team_id) do update set status = 'pending', by_search = false, created_at = excluded.created_at;
  select * into strict v_event from public.events where match_id = p_match_id and team_id = p_team_id;
  perform private.tell_challenged(v_event, array[p_opponent_id]);
end;
$$;

/* As in M10, and the opponent can be left for later. */
create or replace function private.create_match(
  p_team_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_opponent text, p_opponent_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_starts_at timestamptz := private.lisbon_time(p_date, p_time);
  v_venue uuid;
  v_match uuid;
  v_event public.events;
begin
  perform private.lock_team_as_staff(p_team_id);
  perform private.check_start(p_date, p_time);
  if (select count(*) from public.events where team_id = p_team_id and starts_at > now()) >= 60 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  v_venue := private.save_venue(p_team_id, p_venue, p_address);
  insert into private.matches (home_team_id, home_name, away_name) select id, name, nullif(btrim(p_opponent), '') from public.teams where id = p_team_id
    returning id into v_match;
  insert into public.events (team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, created_by, match_id)
    values (p_team_id, 'game', v_starts_at, v_starts_at + make_interval(mins => p_duration_minutes), v_venue,
      p_min_players, p_cost_cents, p_deadline_hours, private.deadline_for(v_starts_at, p_deadline_hours), v_user, v_match)
    returning * into v_event;
  if p_opponent_id is not null then
    perform private.set_opponent(v_match, p_team_id, p_opponent, p_opponent_id);
  end if;
  perform private.notify(array(select user_id from public.team_members where team_id = p_team_id and user_id <> v_user),
    'event_created', v_event, private.next_awake(private.clock()), v_event.starts_at, jsonb_build_object('weekly', false));
  perform private.wake_sender();
  return v_event.id;
end;
$$;

/* As in M10, without teams that blocked one another. */
create or replace function private.past_opponents(p_team_id uuid)
returns table (id uuid, name text, city text)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.city
  from (
    select case when m.home_team_id = p_team_id then m.away_team_id else m.home_team_id end as team_id, max(m.created_at) as latest
    from private.matches m where p_team_id in (m.home_team_id, m.away_team_id) group by 1
  ) o
  join public.teams t on t.id = o.team_id
  where private.is_staff(p_team_id, (select auth.uid())) and not private.is_blocked(p_team_id, t.id)
  order by o.latest desc limit 20;
$$;

-- ---------- answering a challenge ----------

/* As in M10. When the match is being offered to teams nearby, it doesn't say who the captain is. It says the level, how
   many matches they've played and, to each team that was found, which band its pitch is in. */
create or replace function private.challenge_preview(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_match private.matches;
  v_host public.events;
  v_mine jsonb;
  v_teams jsonb;
  v_offered boolean;
begin
  select * into v_match from private.matches where code = upper(btrim(p_code));
  if v_match.id is null then
    return '{"state": "not_found"}';
  end if;
  -- My own team's game, if I'm in one of the two.
  select jsonb_build_object('event_id', e.id) into v_mine
    from public.events e join public.team_members m on m.team_id = e.team_id and m.user_id = v_user
    where e.match_id = v_match.id order by private.is_staff(e.team_id, v_user) desc, e.created_at desc limit 1;
  v_mine := coalesce(v_mine, '{}');
  if (select count(*) from public.events where match_id = v_match.id) > 1 then
    return v_mine || '{"state": "taken"}';
  end if;
  select * into strict v_host from public.events where match_id = v_match.id;
  if v_host.status = 'cancelled' then
    return v_mine || '{"state": "cancelled"}';
  elsif v_host.starts_at <= now() then
    return v_mine || '{"state": "started"}';
  end if;
  -- The teams I can say yes for. One the challenge was taken back from isn't here.
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'invited', i.status is not distinct from 'pending')
      || case when i.by_search and v.lat is not null and o.lat is not null
        then jsonb_build_object('up_to_km', private.opponent_band(private.distance_km(v.lat, v.lon, o.lat, o.lon))) else '{}'::jsonb end
    order by (i.status is not distinct from 'pending') desc, g.created_at), '[]') into v_teams
    from public.teams g
    join public.venues v on v.id = v_host.venue_id
    left join private.match_invites i on i.match_id = v_match.id and i.team_id = g.id
    left join private.open_teams o on o.team_id = g.id
    where v_user in (g.admin_id, g.captain_id) and g.id <> v_host.team_id and i.status is distinct from 'withdrawn';
  if v_teams = '[]' and exists (select 1 from private.match_invites i where i.match_id = v_match.id and i.status = 'withdrawn' and private.is_staff(i.team_id, v_user)) then
    return v_mine || '{"state": "withdrawn"}';
  end if;
  v_offered := exists (select 1 from private.match_invites where match_id = v_match.id and by_search and status <> 'withdrawn');
  return v_mine || (
    select jsonb_build_object('state', 'open', 'terms', private.challenge_terms(v_host),
      'team', t.name, 'city', t.city, 'captain', case when not v_offered then p.display_name end, 'starts_at', v_host.starts_at, 'ends_at', v_host.ends_at,
      'venue', v.name, 'address', v.address, 'cost_cents', v_host.cost_cents, 'teams', v_teams,
      'plays_elsewhere', exists (select 1 from public.team_members m where m.user_id = v_user and m.team_id <> t.id))
      || case when v_offered then jsonb_build_object('level', (select level from private.open_teams where team_id = t.id), 'matches', private.matches_played(t.id))
        else '{}'::jsonb end
    from public.teams t, public.venues v, public.profiles p
    where t.id = v_host.team_id and v.id = v_host.venue_id and p.id = t.captain_id);
end;
$$;

/* "Aceitar", with one of my teams. The first to do it gets the match, unless the challenge was taken back from it. Doing
   it again just opens the game. */
create or replace function private.accept_challenge(p_code text, p_team_id uuid, p_terms text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_match private.matches := private.lock_match((select id from private.matches where code = upper(btrim(p_code))), p_team_id);
  v_host public.events;
  v_event public.events;
  v_awake timestamptz := private.next_awake(private.clock());
begin
  perform private.lock_team_as_staff(p_team_id);
  if v_match.id is null then
    raise exception 'challenge_not_found' using errcode = 'P0001';
  end if;
  select * into v_event from public.events where match_id = v_match.id and team_id = p_team_id;
  select * into v_host from public.events where match_id = v_match.id and team_id <> p_team_id order by team_id limit 1 for update;
  if v_event.id is not null then
    if v_host.id is null then
      raise exception 'own_challenge' using errcode = 'P0001';
    end if;
    return v_event.id;
  end if;
  if (select count(*) from public.events where match_id = v_match.id) > 1 then
    raise exception 'challenge_taken' using errcode = 'P0001';
  elsif v_host.id is null then
    raise exception 'challenge_not_found' using errcode = 'P0001';
  elsif exists (select 1 from private.match_invites where match_id = v_match.id and team_id = p_team_id and status = 'withdrawn') then
    raise exception 'challenge_withdrawn' using errcode = 'P0001';
  elsif v_host.status = 'cancelled' then
    raise exception 'challenge_cancelled' using errcode = 'P0001';
  elsif v_host.starts_at <= now() then
    raise exception 'game_started' using errcode = 'P0001';
  elsif private.challenge_terms(v_host) is distinct from p_terms then
    raise exception 'match_changed' using errcode = 'P0001';
  elsif private.event_paused(v_host.team_id, v_host.starts_at) then
    raise exception 'opponent_unavailable' using errcode = 'P0001';
  end if;
  if (select count(*) from public.events where team_id = p_team_id and starts_at > now()) >= 60 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;

  insert into public.events (team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, created_by, match_id)
    values (p_team_id, 'game', v_host.starts_at, v_host.ends_at, private.share_venue(v_host.venue_id, p_team_id), v_host.min_players, v_host.cost_cents,
      v_host.deadline_hours, private.deadline_for(v_host.starts_at, v_host.deadline_hours), v_user, v_match.id)
    returning * into v_event;
  update private.matches m
    set home_team_id = case when m.home_team_id = v_host.team_id then m.home_team_id else t.id end,
      home_name = case when m.home_team_id = v_host.team_id then m.home_name else t.name end,
      away_team_id = case when m.home_team_id = v_host.team_id then t.id else m.away_team_id end,
      away_name = case when m.home_team_id = v_host.team_id then t.name else m.away_name end,
      -- Left over from a team that was deleted.
      proposal_id = null, proposed_by_home = null, proposed_starts_at = null, proposed_ends_at = null, proposed_venue = null, proposed_address = null
    from public.teams t where m.id = v_match.id and t.id = p_team_id;
  perform private.close_invites(v_host, p_team_id);

  perform private.notify(array(select user_id from public.team_members where team_id = p_team_id and user_id <> v_user),
    'event_created', v_event, v_awake, v_event.starts_at, jsonb_build_object('weekly', false));
  perform private.notify(private.staff_to_tell(v_host.team_id), 'match_accepted', v_host, v_awake, v_host.starts_at);
  perform private.wake_sender();
  return v_event.id;
end;
$$;

/* "Recusar": only for a team that was asked. The match stays open to others, and they can still change their mind. */
create or replace function private.decline_challenge(p_code text, p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select id from private.matches where code = upper(btrim(p_code))), p_team_id);
begin
  perform private.lock_team_as_staff(p_team_id);
  if not exists (select 1 from private.match_invites where match_id = v_match.id and team_id = p_team_id and status = 'pending') then
    raise exception 'challenge_not_found' using errcode = 'P0001';
  end if;
  perform private.refuse_invite(v_match.id, p_team_id);
end;
$$;

/* Challenges to teams where I'm captain or admin, waiting for an answer. */
create or replace function private.my_challenges()
returns table (code text, team_id uuid, team text, opponent text, starts_at timestamptz, venue text)
language sql stable security definer set search_path = ''
as $$
  select m.code, i.id, i.name, t.name, e.starts_at, v.name
  from public.teams i
  join private.match_invites w on w.team_id = i.id and w.status = 'pending'
  join private.matches m on m.id = w.match_id
  join public.events e on e.match_id = m.id and e.status = 'scheduled' and e.starts_at > now()
  join public.teams t on t.id = e.team_id
  join public.venues v on v.id = e.venue_id
  where (select auth.uid()) in (i.admin_id, i.captain_id)
  order by e.starts_at;
$$;

-- ---------- what each team sees ----------

/* As in M11. While the opponent isn't known, the captain and the admin also see which teams were asked and what they said. */
create or replace function private.event_matches(p_team_id uuid, p_event_id uuid)
returns table (event_id uuid, match jsonb)
language sql stable security definer set search_path = ''
as $$
  select e.id, jsonb_build_object('opponent', private.opponent_name(e), 'linked', o.id is not null, 'city', t.city, 'captain', p.display_name)
    || case when o.id is null or e.status = 'cancelled' then '{}'::jsonb else jsonb_build_object('going', private.players_going(o.id)) end
    || case when o.id is null or e.status <> 'cancelled' then '{}'::jsonb
      else jsonb_build_object('cancelled_by_opponent', m.cancelled_by_home is distinct from (m.home_team_id is not distinct from e.team_id)) end
    || case when not s.staff or o.id is not null then '{}'::jsonb
      else jsonb_build_object('code', m.code, 'invited', case when w.name is not null then w.waiting end, 'declined', w.name is not null and w.refused)
        || case when w.name is not null or w.teams is null then '{}'::jsonb else jsonb_build_object('teams', w.teams) end end
    || case when not s.staff or o.id is null or m.proposal_id is null or m.proposed_starts_at <= now() then '{}'::jsonb
      else jsonb_build_object('change', jsonb_build_object('id', m.proposal_id, 'mine', m.proposed_by_home = (m.home_team_id is not distinct from e.team_id),
        'starts_at', m.proposed_starts_at, 'ends_at', m.proposed_ends_at, 'venue', m.proposed_venue, 'address', m.proposed_address)) end
    || case when r.state is null then '{}'::jsonb
      else jsonb_build_object('result', jsonb_strip_nulls(jsonb_build_object('state', r.state, 'us', r.us, 'them', r.them, 'mine', r.mine,
        'their_us', case when r.state = 'disputed' then r.their_us end, 'their_them', case when r.state = 'disputed' then r.their_them end,
        'closed', r.linked and r.state = 'final', 'counts_at', r.counts_at, 'version', r.version,
        'lineup', case when r.lineup_saved then (
          select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'goals', l.goals) order by l.goals desc, l.name), '[]') from private.match_lineup(e.id) l) end,
        'their_scorers', (
          select jsonb_agg(jsonb_build_object('name', l.name, 'goals', l.goals) order by l.goals desc, l.name) from private.match_lineup(o.id) l where l.goals > 0)))) end
  from public.events e
  join private.matches m on m.id = e.match_id
  cross join lateral (select private.is_staff(e.team_id, (select auth.uid())) as staff) s
  cross join lateral private.match_result(e) r
  -- With a name, one team may have been asked. Without one, up to 5, and more that already answered.
  cross join lateral (
    select private.opponent_name(e) as name, (array_agg(i.team_id order by i.created_at) filter (where i.status = 'pending'))[1] as waiting,
      coalesce(bool_or(i.status = 'declined' and x.name = private.opponent_name(e)) and not bool_or(i.status = 'pending'), false) as refused,
      jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'status', i.status) order by i.created_at, x.name) filter (where i.status in ('pending', 'declined')) as teams
    from private.match_invites i join public.teams x on x.id = i.team_id where i.match_id = m.id) w
  left join public.events o on o.match_id = e.match_id and o.id <> e.id
  left join public.teams t on t.id = o.team_id
  left join public.profiles p on p.id = t.captain_id
  where exists (select 1 from public.team_members x where x.team_id = e.team_id and x.user_id = (select auth.uid()))
    and case when p_event_id is null then e.team_id = p_team_id and e.ends_at > now() else e.id = p_event_id end;
$$;

-- ---------- a match that never found an opponent ----------

/* As in M11, except for a match nobody accepted: there was probably no match, so nobody is asked how it went. */
create or replace function private.queue_result_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_event public.events;
  v_count integer := 0;
begin
  if private.next_awake(v_now) <> v_now then
    return 0;
  end if;
  for v_event in
    select e.* from public.events e
    where e.match_id is not null and e.status = 'scheduled' and e.ends_at between v_now - interval '24 hours' and v_now
      and not exists (select 1 from private.match_scores s where s.match_id = e.match_id) and not private.event_paused(e.team_id, e.starts_at)
      and private.opponent_name(e) is not null
  loop
    v_count := v_count + private.notify(private.staff_to_tell(v_event.team_id), 'result_missing', v_event, v_now, v_event.ends_at + interval '3 days',
      p_about => private.lisbon_day(v_event.ends_at));
  end loop;
  return v_count;
end;
$$;

/* As in M11, except for a match nobody accepted: it's only here if someone wrote a score. */
create or replace function private.team_results(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_member(p_team_id, private.require_user());
  return (
    with played as materialized (
      select e.id, e.starts_at, e.ends_at, private.opponent_name(e) as opponent, r.*
      from public.events e cross join lateral private.match_result(e) r
      where e.team_id = p_team_id and e.match_id is not null and e.status = 'scheduled' and e.starts_at <= private.clock()
        and (r.state is not null or (e.ends_at <= private.clock() and private.opponent_name(e) is not null))
    ), numbers as (
      select n.user_id, count(*) as matches, sum(n.goals) as goals
      from (
        select l.user_id, l.goals from played p join private.match_players l on l.event_id = p.id where p.lineup_saved and l.user_id is not null
        union all
        select v.user_id, 0 from played p join public.rsvps v on v.event_id = p.id and v.status = 'going' where p.state = 'final' and not p.lineup_saved
      ) n group by n.user_id
    )
    select jsonb_build_object(
      'record', (select jsonb_build_object('won', count(*) filter (where us > them), 'drawn', count(*) filter (where us = them), 'lost', count(*) filter (where us < them),
          'scored', coalesce(sum(us), 0), 'conceded', coalesce(sum(them), 0)) from played where state = 'final'),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('event_id', id, 'opponent', opponent, 'starts_at', starts_at, 'ends_at', ends_at,
          'state', state, 'us', us, 'them', them, 'mine', mine, 'lineup', lineup_saved) order by starts_at desc), '[]')
        from (select * from played order by starts_at desc limit 100) latest),
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', n.user_id, 'name', p.display_name, 'matches', n.matches, 'goals', n.goals)
          order by n.goals desc, n.matches desc, p.display_name), '[]')
        from numbers n
        join public.team_members m on m.team_id = p_team_id and m.user_id = n.user_id
        join public.profiles p on p.id = n.user_id)));
end;
$$;

-- ---------- the sender ----------

/* As in M11, and each challenged team has its own alert, which isn't sent once it has nothing to answer. */
create or replace function private.claim_notifications(p_key text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_awake timestamptz := private.next_awake(v_now);
  v_ids uuid[];
  v_items jsonb;
  -- The free email plan sends 100 a day, shared with the login codes. The codes must always fit.
  v_emails_left integer := 60 - (
    select count(*) from private.notification_queue
    where outcome = 'email' and done_at >= date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC');
begin
  perform private.check_sender(p_key);

  -- Whatever is late (a failed push being retried, a call that never came) respects the quiet hours too.
  -- Two things may still go out: a cancelled game that's about to start, and the message someone is
  -- waiting for after turning notifications on.
  update private.notification_queue q set send_after = v_awake
    from public.notifications n left join public.events e on e.id = n.event_id
    where v_awake > v_now and n.id = q.notification_id
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now
      and n.type <> 'push_on'
      and (n.type <> 'event_cancelled' or coalesce(e.starts_at, q.expires_at) >= v_awake + interval '2 hours');

  delete from public.notifications n
    using private.notification_queue q, public.events e
    where q.notification_id = n.id and e.id = n.event_id
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now
      and case
        when (e.status = 'cancelled') <> (n.type = 'event_cancelled') then true
        when n.type not in ('event_cancelled', 'event_changed', 'invite_left', 'invite_full', 'invite_removed')
          and private.event_paused(e.team_id, e.starts_at) then true
        when n.type in ('reminder_first', 'reminder_last', 'reminder_manual') then
          exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = n.user_id and r.status is not null)
        when n.type = 'players_missing' then private.players_going(e.id) >= e.min_players
        when n.type = 'player_invited' then
          not exists (select 1 from public.player_invites i where i.event_id = e.id and i.user_id = n.user_id and i.status = 'pending')
        when n.type = 'sides_confirmed' then
          not exists (select 1 from private.event_lineup(e.id) l where l.user_id = n.user_id and l.going and l.side = n.payload ->> 'side')
        when n.type = 'match_change_proposed' then
          not exists (select 1 from private.matches m where m.id = e.match_id and m.proposal_id::text = n.payload ->> 'proposal')
        when n.type = 'result_missing' then exists (select 1 from private.match_scores s where s.match_id = e.match_id)
        when n.type = 'result_written' then
          not exists (select 1 from private.match_result(e) r where r.state = 'waiting' and not r.mine
            and r.us = (n.payload ->> 'us')::integer and r.them = (n.payload ->> 'them')::integer)
        when n.type = 'result_disputed' then
          not exists (select 1 from private.match_result(e) r where r.state = 'disputed'
            and r.their_us = (n.payload ->> 'us')::integer and r.their_them = (n.payload ->> 'them')::integer)
        else false
      end;

  delete from public.notifications n
    using private.notification_queue q, public.poll_votes v
    where q.notification_id = n.id and v.poll_id = n.poll_id and v.user_id = n.user_id and v.option_id is not null
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now;

  delete from public.notifications n
    using private.notification_queue q, public.expenses x, public.expense_shares s
    where q.notification_id = n.id and x.id = n.expense_id and s.expense_id = x.id and s.user_id = n.user_id
      and s.status <> 'owed' and x.paid_by is distinct from n.user_id
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now;

  delete from public.notifications n
    using private.notification_queue q
    where q.notification_id = n.id and n.type like 'plan_%' and not private.plan_alert_holds(n)
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now;

  delete from public.notifications n
    using private.notification_queue q
    where q.notification_id = n.id and n.type = 'match_challenged'
      and not exists (
        select 1 from private.match_invites i join public.events e on e.match_id = i.match_id
        where i.match_id = n.match_id and i.team_id = n.team_id and i.status = 'pending' and e.status = 'scheduled' and e.starts_at > v_now)
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now;

  update private.notification_queue
    set done_at = v_now, leased_until = null, outcome = case when expires_at <= v_now then 'expired' else 'failed' end
    where done_at is null and send_after <= v_now and coalesce(leased_until, v_now) <= v_now
      and (expires_at <= v_now or attempts >= 5);

  with due as (
    select notification_id from private.notification_queue
    where done_at is null and send_after <= v_now and coalesce(leased_until, v_now) <= v_now
    order by send_after limit 50 for update skip locked
  ), claimed as (
    update private.notification_queue q set leased_until = v_now + interval '2 minutes', attempts = q.attempts + 1
      from due where q.notification_id = due.notification_id
      returning q.notification_id
  )
  select array_agg(notification_id) into v_ids from claimed;

  -- A game may have changed while its alert waited for the morning.
  update public.notifications n set payload = n.payload || private.event_payload(e)
    from public.events e where e.id = n.event_id and n.id = any (v_ids);
  update public.notifications n set payload = n.payload || private.challenge_payload(e, n.team_id)
    from public.events e where e.match_id = n.match_id and n.type = 'match_challenged' and n.id = any (v_ids);

  with ready as (
    select n.id, n.type, n.event_id, n.poll_id, n.expense_id, n.payload, n.created_at, d.devices,
      greatest(60, least(259200, extract(epoch from q.expires_at - v_now)))::integer as ttl,
      case when n.type like 'plan_%' then u.email
        when d.devices is null and p.email_alerts
        and exists (select 1 from public.team_members m where m.team_id = n.team_id and m.user_id = n.user_id)
        and (n.type in ('event_created', 'event_cancelled', 'event_restored', 'reminder_last')
          -- A change is only worth an email if someone could turn up at the wrong time within a day.
          or (n.type = 'event_changed'
            and least(e.starts_at, (n.payload ->> 'was_starts_at')::timestamptz) < v_now + interval '24 hours'))
        then u.email end as email
    from private.notification_queue q
    join public.notifications n on n.id = q.notification_id
    join public.profiles p on p.id = n.user_id
    join auth.users u on u.id = n.user_id
    left join public.events e on e.id = n.event_id
    left join lateral (
      select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) as devices
      from private.push_subscriptions s where s.user_id = n.user_id and s.gone_at is null and not q.push_failed) d on true
    where q.notification_id = any (v_ids)
  ), numbered as (
    select r.*, count(r.email) over (order by r.created_at, r.id) as email_number from ready r
  )
  select jsonb_agg(jsonb_build_object('id', id, 'type', type, 'event_id', event_id, 'poll_id', poll_id, 'expense_id', expense_id, 'payload', payload, 'ttl', ttl,
      'devices', coalesce(devices, '[]'), 'email', case when email_number <= v_emails_left then email end)) into v_items
    from numbered where devices is not null or (email is not null and email_number <= v_emails_left);

  -- The rest only shows up in the bell.
  update private.notification_queue q set done_at = v_now, leased_until = null, outcome = 'inbox'
    where q.notification_id = any (v_ids)
      and not exists (select 1 from jsonb_array_elements(v_items) i where (i ->> 'id')::uuid = q.notification_id);

  return jsonb_build_object('vapid_public', private.secret('vapid_public'), 'vapid_private', private.secret('vapid_private'),
    'items', coalesce(v_items, '[]'));
end;
$$;

drop function private.challenge_payload(uuid);

-- ---------- what the app can call ----------

create function public.open_team_settings(p_team_id uuid) returns jsonb
  language sql stable set search_path = '' as $$ select private.open_team_settings(p_team_id) $$;
create function public.save_open_area(p_team_id uuid, p_area text, p_lat numeric, p_lon numeric) returns void
  language sql set search_path = '' as $$ select private.save_open_area(p_team_id, p_area, p_lat, p_lon) $$;
create function public.save_open_team(p_team_id uuid, p_open boolean, p_level text, p_max_distance_km integer, p_days integer[], p_adult boolean default false) returns void
  language sql set search_path = '' as $$ select private.save_open_team(p_team_id, p_open, p_level, p_max_distance_km, p_days, p_adult) $$;
create function public.forget_open_area(p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.forget_open_area(p_team_id) $$;
create function public.save_staff_phone(p_team_id uuid, p_phone text default null) returns void
  language sql set search_path = '' as $$ select private.save_staff_phone(p_team_id, p_phone) $$;
create function public.match_contacts(p_event_id uuid) returns table (name text, phone text)
  language sql stable set search_path = '' as $$ select * from private.match_contacts(p_event_id) $$;
create function public.find_opponents(p_event_id uuid) returns table (id uuid, name text, city text, level text, matches integer, up_to_km integer)
  language sql set search_path = '' as $$ select * from private.find_opponents(p_event_id) $$;
create function public.challenge_teams(p_event_id uuid, p_team_ids uuid[]) returns integer
  language sql set search_path = '' as $$ select private.challenge_teams(p_event_id, p_team_ids) $$;
create function public.withdraw_challenge(p_event_id uuid, p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.withdraw_challenge(p_event_id, p_team_id) $$;
create function public.block_team(p_team_id uuid, p_code text) returns void
  language sql set search_path = '' as $$ select private.block_team(p_team_id, p_code) $$;
create function public.unblock_team(p_team_id uuid, p_blocked_id uuid) returns void
  language sql set search_path = '' as $$ select private.unblock_team(p_team_id, p_blocked_id) $$;

-- ---------- grants ----------

revoke all on private.open_teams, private.match_invites, private.blocked_teams, private.staff_phones from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.open_team_settings(uuid), public.open_team_settings(uuid),
  private.save_open_area(uuid, text, numeric, numeric), public.save_open_area(uuid, text, numeric, numeric),
  private.save_open_team(uuid, boolean, text, integer, integer[], boolean), public.save_open_team(uuid, boolean, text, integer, integer[], boolean),
  private.forget_open_area(uuid), public.forget_open_area(uuid),
  private.save_staff_phone(uuid, text), public.save_staff_phone(uuid, text),
  private.match_contacts(uuid), public.match_contacts(uuid),
  private.find_opponents(uuid), public.find_opponents(uuid),
  private.challenge_teams(uuid, uuid[]), public.challenge_teams(uuid, uuid[]),
  private.withdraw_challenge(uuid, uuid), public.withdraw_challenge(uuid, uuid),
  private.block_team(uuid, text), public.block_team(uuid, text),
  private.unblock_team(uuid, uuid), public.unblock_team(uuid, uuid)
  to authenticated;
