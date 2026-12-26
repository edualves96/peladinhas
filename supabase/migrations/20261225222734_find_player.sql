-- M6: "Encontrar jogador". A game that's short of players can be filled by someone from outside the team.
--
-- Three things must hold, whatever the app asks for:
-- - nobody can read where someone else lives. We only keep an area of about 1 km, and the search only
--   answers in three bands. Someone who moves a pitch around on purpose could work out that area, so the
--   number of places they can search around is limited;
-- - someone invited sees that one game, and only what my_game_invites() returns about it;
-- - a found player pays their own part, and sees nobody else's.
-- As before, the app only reads these tables, and every change goes through a function that checks who
-- is asking. Everything new goes by private.clock(), so the tests can set the time.

-- ---------- tables ----------

alter table public.venues
  add column lat numeric(8, 5) check (lat between -90 and 90),
  add column lon numeric(8, 5) check (lon between -180 and 180),
  add constraint venues_whole_point check ((lat is null) = (lon is null));
comment on column public.venues.lat is 'Where the pitch is, once the captain or the admin marks it on the map.';

create table public.player_locations (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  area_label text not null check (char_length(btrim(area_label)) between 2 and 60),
  -- Two decimals are about 1 km. The columns have no room for more, so a home address can't be kept here
  -- even if the app sends one.
  lat numeric(4, 2) not null check (lat between -90 and 90),
  lon numeric(5, 2) not null check (lon between -180 and 180),
  open_for_match boolean not null default false,
  -- When they said they're 18 or older. Nobody can be found without it.
  adult_at timestamptz,
  max_distance_km smallint not null default 5 check (max_distance_km in (2, 5, 10)),
  -- 0 = Monday.
  available_days smallint[] not null default '{0,1,2,3,4,5,6}'
    check (available_days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(available_days) > 0),
  updated_at timestamptz not null default now(),
  constraint player_locations_adults_only check (not open_for_match or adult_at is not null)
);
comment on table public.player_locations is '"Aberto para jogo": roughly where someone lives and when they can play. Only they can read it.';
create index player_locations_open_idx on public.player_locations (lat, lon) where open_for_match;
create trigger player_locations_set_updated_at before update on public.player_locations
  for each row execute function private.set_updated_at();

create table public.player_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  team_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- As they were when invited. The team can't look up someone from outside.
  name text not null,
  position text,
  invited_by uuid references public.profiles (id) on delete set null,
  -- left: accepted and dropped out. removed: taken off the list by the team. full: the game got enough
  -- players first. Only that last one can be invited again.
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'left', 'removed', 'full')),
  created_at timestamptz not null,
  answered_at timestamptz,
  unique (event_id, user_id),
  foreign key (event_id, team_id) references public.events (id, team_id) on delete cascade
);
comment on table public.player_invites is 'Players from outside the team invited to one game.';
create index player_invites_event_idx on public.player_invites (event_id, team_id);
create index player_invites_user_idx on public.player_invites (user_id);
create index player_invites_team_idx on public.player_invites (team_id);
create index player_invites_invited_by_idx on public.player_invites (invited_by);

alter table public.event_guests
  add column user_id uuid references public.profiles (id) on delete cascade,
  add constraint event_guests_once unique (event_id, user_id);
comment on column public.event_guests.user_id is 'Set for a player who accepted an invite. Empty for a friend someone brought.';
create index event_guests_user_idx on public.event_guests (user_id);

create table private.player_searches (
  user_id uuid not null references public.profiles (id) on delete cascade,
  lat numeric(6, 3) not null,
  lon numeric(6, 3) not null,
  searched_at timestamptz not null,
  primary key (user_id, lat, lon)
);
comment on table private.player_searches is 'The places someone searched around in the last week, to stop anyone from sweeping an area.';

-- ---------- who can see what ----------

alter table public.player_locations enable row level security;
alter table public.player_invites enable row level security;
alter table private.player_searches enable row level security;

create policy "player_locations: read own" on public.player_locations
  for select to authenticated using (user_id = (select auth.uid()));
-- Someone invited isn't here: they get my_game_invites() instead.
create policy "player_invites: members read" on public.player_invites
  for select to authenticated using (team_id in (select private.my_team_ids()));

-- ---------- alerts ----------

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed'));

-- ---------- every player: "Aberto para jogo" ----------

create function private.save_match_area(p_area text, p_lat numeric, p_lon numeric)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.player_locations (user_id, area_label, lat, lon) values (private.require_user(), btrim(p_area), p_lat, p_lon)
    on conflict (user_id) do update set area_label = excluded.area_label, lat = excluded.lat, lon = excluded.lon;
$$;

/* p_adult: they've just said they're 18 or older. It's asked once. */
create function private.save_match_settings(p_open boolean, p_max_distance_km integer, p_days integer[], p_adult boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_place public.player_locations;
begin
  select * into v_place from public.player_locations where user_id = private.require_user() for update;
  if v_place.user_id is null then
    raise exception 'no_area' using errcode = 'P0001';
  end if;
  if p_open and v_place.adult_at is null and not coalesce(p_adult, false) then
    raise exception 'adults_only' using errcode = 'P0001';
  end if;
  update public.player_locations set open_for_match = p_open, max_distance_km = p_max_distance_km,
      available_days = array(select distinct d from unnest(p_days) d order by d),
      adult_at = coalesce(adult_at, case when p_adult then private.clock() end)
    where user_id = v_place.user_id;
end;
$$;

/* "Apagar a minha zona". */
create function private.forget_match_area()
returns void
language sql security definer set search_path = ''
as $$ delete from public.player_locations where user_id = private.require_user() $$;

-- ---------- the captain and admin: where the pitch is ----------

create function private.set_pitch_location(p_venue_id uuid, p_lat numeric, p_lon numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_team_as_staff((select team_id from public.venues where id = p_venue_id));
  update public.venues set lat = p_lat, lon = p_lon where id = p_venue_id;
end;
$$;

/* A pitch with another address is somewhere else, and "Abrir no mapa" would take people to the old place.
   Adding the address that was missing doesn't move it. */
create function private.venue_moved()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.lat := null;
  new.lon := null;
  return new;
end;
$$;

create trigger venues_moved before update of address on public.venues
  for each row when (old.address <> '' and new.address <> '' and lower(btrim(new.address)) <> lower(btrim(old.address)))
  execute function private.venue_moved();

-- ---------- finding players ----------

/* In a straight line. */
create function private.distance_km(p_lat1 numeric, p_lon1 numeric, p_lat2 numeric, p_lon2 numeric)
returns double precision
language sql immutable set search_path = ''
as $$
  select 12742 * asin(sqrt(least(1,
    sin(radians(p_lat2 - p_lat1) / 2) ^ 2 + cos(radians(p_lat1)) * cos(radians(p_lat2)) * sin(radians(p_lon2 - p_lon1) / 2) ^ 2)));
$$;

/* Games someone has played with any team, as a member or as a found player. */
create function private.games_played(p_user_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select ((select count(*) from public.rsvps r join public.events e on e.id = r.event_id
      where r.user_id = p_user_id and r.status = 'going' and e.status = 'scheduled' and e.ends_at <= private.clock())
    + (select count(*) from public.event_guests g join public.events e on e.id = g.event_id
      where g.user_id = p_user_id and e.status = 'scheduled' and e.ends_at <= private.clock()))::integer;
$$;

/* Who can be found for this game, and in which band: up to 2, 5 or 10 km from the pitch. They're open for a
   match, the pitch isn't further than they want to go, they can play on that weekday, they aren't in the
   team, and they don't have another game at that time. Whoever has 5 invites to answer is left alone. */
create function private.open_players(p_event public.events)
returns table (user_id uuid, name text, "position" text, up_to_km integer)
language sql stable security definer set search_path = ''
as $$
  select l.user_id, p.display_name, p.position, case when d.km < 2 then 2 when d.km < 5 then 5 else 10 end
  from public.venues v
  join public.player_locations l on l.open_for_match and l.lat between v.lat - 0.1 and v.lat + 0.1
  cross join lateral (select private.distance_km(v.lat, v.lon, l.lat, l.lon) as km) d
  join public.profiles p on p.id = l.user_id
  where v.id = p_event.venue_id and d.km < l.max_distance_km
    and extract(isodow from p_event.starts_at at time zone 'Europe/Lisbon') - 1 = any (l.available_days)
    and not exists (select 1 from public.team_members m where m.team_id = p_event.team_id and m.user_id = l.user_id)
    and not exists (select 1 from public.player_invites i where i.event_id = p_event.id and i.user_id = l.user_id and i.status <> 'full')
    and (select count(*) from public.player_invites i join public.events e on e.id = i.event_id
      where i.user_id = l.user_id and i.status = 'pending' and e.status = 'scheduled' and e.starts_at > private.clock()) < 5
    and not exists (
      select 1 from public.events e
      where e.status = 'scheduled' and e.starts_at < p_event.ends_at and e.ends_at > p_event.starts_at
        and (exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = l.user_id and r.status = 'going')
          or exists (select 1 from public.event_guests g where g.event_id = e.id and g.user_id = l.user_id)));
$$;

/* A coming game that needs players, for a member to look for more. Anyone can make a team and put its pitch
   anywhere, so this also counts the places someone looks around: 5 a week, which is plenty for real games. */
create function private.lock_event_to_fill(p_event_id uuid)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_event public.events := private.lock_event_as_member(p_event_id);
  v_venue public.venues;
begin
  if v_event.starts_at <= v_now then
    raise exception 'game_started' using errcode = 'P0001';
  end if;
  if private.players_going(v_event.id) >= v_event.min_players then
    raise exception 'game_complete' using errcode = 'P0001';
  end if;
  select * into strict v_venue from public.venues where id = v_event.venue_id;
  if v_venue.lat is null then
    raise exception 'pitch_not_marked' using errcode = 'P0001';
  end if;
  delete from private.player_searches where user_id = v_user and searched_at <= v_now - interval '7 days';
  insert into private.player_searches (user_id, lat, lon, searched_at) values (v_user, v_venue.lat, v_venue.lon, v_now)
    on conflict (user_id, lat, lon) do update set searched_at = excluded.searched_at;
  if (select count(*) from private.player_searches where user_id = v_user) > 5 then
    raise exception 'too_many_searches' using errcode = 'P0001';
  end if;
  return v_event;
end;
$$;

/* The nearest band first. Inside a band the order says nothing about who is nearer. */
create function private.find_players(p_event_id uuid, p_radius_km integer)
returns table (user_id uuid, name text, "position" text, games integer, up_to_km integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_event public.events := private.lock_event_to_fill(p_event_id);
begin
  return query
    select o.user_id, o.name, o.position, private.games_played(o.user_id), o.up_to_km
    from private.open_players(v_event) o
    where o.up_to_km <= p_radius_km
    order by o.up_to_km, 4 desc, o.name, o.user_id
    limit 50;
end;
$$;

/* Any member can invite, up to 15 players waiting to answer per game. Only people the search would show
   right now: the others are skipped. Returns how many were invited. */
create function private.invite_players(p_event_id uuid, p_user_ids uuid[])
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_event public.events := private.lock_event_to_fill(p_event_id);
  v_room integer := 15 - (select count(*) from public.player_invites where event_id = v_event.id and status = 'pending');
  v_invited uuid[];
begin
  if v_room <= 0 then
    raise exception 'too_many_invites' using errcode = 'P0001';
  end if;
  with invited as (
    insert into public.player_invites as i (event_id, team_id, user_id, name, position, invited_by, created_at)
      select v_event.id, v_event.team_id, o.user_id, o.name, o.position, v_user, v_now
      from private.open_players(v_event) o
      where o.user_id = any (p_user_ids)
      order by o.up_to_km, o.name, o.user_id
      limit v_room
      on conflict (event_id, user_id) do update
      set status = 'pending', name = excluded.name, position = excluded.position, invited_by = excluded.invited_by,
        created_at = excluded.created_at, answered_at = null
      where i.status = 'full'
      returning i.user_id
  )
  select array_agg(user_id) into v_invited from invited;
  if v_invited is null then
    raise exception 'player_unavailable' using errcode = 'P0001';
  end if;
  -- "Já está completo", if that was still waiting for the morning.
  perform private.take_back(v_event.id, 'invite_full', v_invited);
  perform private.notify(v_invited, 'player_invited', v_event, private.next_awake(v_now), v_event.starts_at,
    jsonb_build_object('by', (select display_name from public.profiles where id = v_user),
      'each_cents', round(v_event.cost_cents::numeric / v_event.min_players)));
  perform private.wake_sender();
  return cardinality(v_invited);
end;
$$;

-- ---------- the invited player ----------

/* Everything someone invited can see. No names of who's playing, and once the game is full, or the team took
   them off the list, only which game it was. */
create function private.my_game_invites()
returns table (event_id uuid, status text, invited_by text, team text, kind text, starts_at timestamptz, ends_at timestamptz,
  cancelled boolean, venue text, address text, lat numeric, lon numeric, each_cents integer, going integer, min_players integer)
language sql stable security definer set search_path = ''
as $$
  select e.id, i.status, b.display_name, t.name, e.kind, e.starts_at, e.ends_at, e.status = 'cancelled',
    case when s.shown then v.name end, case when s.shown then v.address end, case when s.shown then v.lat end, case when s.shown then v.lon end,
    case when s.shown then round(e.cost_cents::numeric / e.min_players)::integer end,
    case when s.shown then private.players_going(e.id) end, case when s.shown then e.min_players::integer end
  from public.player_invites i
  join public.events e on e.id = i.event_id
  join public.teams t on t.id = e.team_id
  join public.venues v on v.id = e.venue_id
  left join public.profiles b on b.id = i.invited_by
  cross join lateral (select i.status not in ('full', 'removed') as shown) s
  where i.user_id = (select auth.uid())
    and (e.ends_at > private.clock() or (i.status = 'accepted' and e.ends_at > private.clock() - interval '30 days'))
  order by e.starts_at, e.id;
$$;

/* Tells whoever invited them and the captain, unless they've left the team. */
create function private.notify_answer(p_invite public.player_invites, p_type text, p_event public.events, p_except uuid[] default '{}')
returns void
language sql security definer set search_path = ''
as $$
  select private.notify(
    array(
      select m.user_id from public.team_members m join public.teams t on t.id = m.team_id
      where m.team_id = p_event.team_id and m.user_id in (t.captain_id, p_invite.invited_by) and m.user_id <> all (p_except)),
    p_type, p_event, private.next_awake(private.clock()), p_event.starts_at,
    jsonb_build_object('player', p_invite.name, 'invite', p_invite.id));
$$;

/* Yes, no, or dropping out after a yes. First to accept gets the place: the lock on the game makes two
   people taking the last one wait for each other. A no can become a yes while there's still room. */
create function private.answer_player_invite(p_event_id uuid, p_accept boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_event public.events;
  v_invite public.player_invites;
  v_never_told uuid[];
begin
  select * into v_event from public.events where id = p_event_id for update;
  select * into v_invite from public.player_invites where event_id = p_event_id and user_id = v_user for update;
  if v_invite.id is null or v_invite.status = 'removed' then
    raise exception 'no_invite' using errcode = 'P0001';
  end if;
  if v_event.starts_at <= v_now then
    raise exception 'game_started' using errcode = 'P0001';
  end if;

  if coalesce(p_accept, false) then
    if v_invite.status = 'accepted' then
      return v_invite.status;
    end if;
    if v_event.status = 'cancelled' then
      raise exception 'game_cancelled' using errcode = 'P0001';
    end if;
    if v_invite.status = 'full' or private.players_going(v_event.id) >= v_event.min_players then
      raise exception 'game_complete' using errcode = 'P0001';
    end if;
    -- Before the guest goes in: that may complete the game, and close every invite still waiting.
    update public.player_invites set status = 'accepted', answered_at = v_now,
        name = (select display_name from public.profiles where id = v_user)
      where id = v_invite.id returning * into v_invite;
    insert into public.event_guests (event_id, team_id, user_id, name, added_by)
      values (v_event.id, v_event.team_id, v_user, v_invite.name, v_invite.invited_by);
    perform private.take_back_answer(v_invite.id, 'invite_left');
    perform private.notify_answer(v_invite, 'invite_accepted', v_event);
  elsif v_invite.status = 'accepted' then
    update public.player_invites set status = 'left', answered_at = v_now where id = v_invite.id;
    delete from public.event_guests where event_id = v_event.id and user_id = v_user;
    -- Whoever hadn't heard that they were coming doesn't need to hear that they aren't.
    v_never_told := private.take_back_answer(v_invite.id, 'invite_accepted');
    perform private.notify_answer(v_invite, 'invite_left', v_event, v_never_told);
  elsif v_invite.status = 'pending' then
    update public.player_invites set status = 'declined', answered_at = v_now where id = v_invite.id;
  end if;
  perform private.wake_sender();
  return (select status from public.player_invites where id = v_invite.id);
end;
$$;

-- ---------- when the game has enough players ----------

/* The invites nobody answered close, and those players are told. */
create function private.close_full_invites(p_event_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_event public.events;
  v_closed uuid[];
  v_never_told uuid[];
begin
  if not exists (select 1 from public.player_invites where event_id = p_event_id and status = 'pending') then
    return;
  end if;
  select * into v_event from public.events where id = p_event_id;
  if v_event.status = 'cancelled' or v_event.starts_at <= v_now or private.players_going(p_event_id) < v_event.min_players then
    return;
  end if;
  with closed as (
    update public.player_invites set status = 'full', answered_at = v_now where event_id = p_event_id and status = 'pending' returning user_id
  )
  select array_agg(user_id) into v_closed from closed;
  v_never_told := private.take_back(p_event_id, 'player_invited');
  perform private.notify(array(select u from unnest(v_closed) u where u <> all (v_never_told)),
    'invite_full', v_event, private.next_awake(v_now), v_event.starts_at);
  perform private.wake_sender();
end;
$$;

/* Someone said "Vou", a guest was added, or the game now needs fewer players. */
create function private.maybe_full()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'events' then
    perform private.close_full_invites(new.id);
  else
    perform private.close_full_invites(new.event_id);
  end if;
  return null;
end;
$$;

create trigger rsvps_maybe_full after insert or update of status on public.rsvps
  for each row when (new.status = 'going') execute function private.maybe_full();
create trigger event_guests_maybe_full after insert on public.event_guests
  for each row execute function private.maybe_full();
create trigger events_maybe_full after update of min_players on public.events
  for each row when (new.min_players < old.min_players) execute function private.maybe_full();

/* A found player who joins the team stops being a guest: their yes becomes a "Vou". */
create function private.guest_becomes_member()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  with gone as (
    delete from public.event_guests g using public.events e
      where e.id = g.event_id and g.team_id = new.team_id and g.user_id = new.user_id and e.starts_at > private.clock()
      returning g.event_id
  )
  insert into public.rsvps (event_id, user_id, team_id, status, answered_at)
    select event_id, new.user_id, new.team_id, 'going', private.clock() from gone
    on conflict (event_id, user_id) do nothing;
  delete from public.player_invites i using public.events e
    where e.id = i.event_id and i.team_id = new.team_id and i.user_id = new.user_id and e.starts_at > private.clock();
  return null;
end;
$$;

create trigger team_members_guest_becomes_member after insert on public.team_members
  for each row execute function private.guest_becomes_member();

-- ---------- alerts: taking some back, and who hears about a game ----------

/* Takes back alerts about a game that haven't gone out yet. Returns who never heard: not whoever had already
   seen it in the app, which shows an alert at once even when the phone waits for the morning. */
create or replace function private.take_back(p_event_id uuid, p_type text)
returns uuid[]
language sql security definer set search_path = ''
as $$
  with gone as (
    delete from public.notifications n using private.notification_queue q
      where q.notification_id = n.id and n.event_id = p_event_id and n.type = p_type
        and q.done_at is null and q.leased_until is null
      returning n.user_id, n.read_at
  )
  select coalesce(array_agg(user_id) filter (where read_at is null), '{}') from gone;
$$;

/* The same, for these people only. */
create function private.take_back(p_event_id uuid, p_type text, p_users uuid[])
returns uuid[]
language sql security definer set search_path = ''
as $$
  with gone as (
    delete from public.notifications n using private.notification_queue q
      where q.notification_id = n.id and n.event_id = p_event_id and n.type = p_type and n.user_id = any (p_users)
        and q.done_at is null and q.leased_until is null
      returning n.user_id, n.read_at
  )
  select coalesce(array_agg(user_id) filter (where read_at is null), '{}') from gone;
$$;

/* The same, for what one found player answered. */
create function private.take_back_answer(p_invite_id uuid, p_type text)
returns uuid[]
language sql security definer set search_path = ''
as $$
  with gone as (
    delete from public.notifications n using private.notification_queue q, public.player_invites i
      where q.notification_id = n.id and i.id = p_invite_id and n.event_id = i.event_id and n.type = p_type
        and n.payload ->> 'invite' = p_invite_id::text
        and q.done_at is null and q.leased_until is null
      returning n.user_id, n.read_at
  )
  select coalesce(array_agg(user_id) filter (where read_at is null), '{}') from gone;
$$;

/* Everyone who should hear when a game changes: the team, with their answers, and the players found for it. */
create function private.event_people(p_event public.events)
returns table (user_id uuid, status text)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, r.status from public.team_members m
  left join public.rsvps r on r.event_id = p_event.id and r.user_id = m.user_id
  where m.team_id = p_event.team_id
  union all
  select g.user_id, 'going' from public.event_guests g where g.event_id = p_event.id and g.user_id is not null;
$$;

/* As in M3, and now for found players too. */
create or replace function private.set_event_cancelled(p_event_id uuid, p_cancelled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_user uuid := private.require_user();
  v_awake timestamptz := private.next_awake(private.clock());
  v_never_told uuid[];
begin
  if (v_event.status = 'cancelled') = p_cancelled then
    return;
  end if;
  update public.events set status = case when p_cancelled then 'cancelled' else 'scheduled' end
    where id = v_event.id returning * into v_event;
  v_never_told := private.take_back(v_event.id, case when p_cancelled then 'event_created' else 'event_cancelled' end);
  if p_cancelled then
    v_never_told := v_never_told || private.take_back(v_event.id, 'event_restored');
  end if;
  perform private.notify(
    array(
      select p.user_id from private.event_people(v_event) p
      where p.user_id <> v_user and p.user_id <> all (v_never_told) and p.status is distinct from 'not_going'),
    case when p_cancelled then 'event_cancelled' else 'event_restored' end, v_event,
    case when p_cancelled and v_event.starts_at < v_awake + interval '2 hours' then private.clock() else v_awake end,
    v_event.starts_at);
  perform private.wake_sender();
end;
$$;

/* As in M3, and now for found players too. An invite still waiting for the morning goes out with the new time. */
create or replace function private.notify_changed(p_before public.events[], p_chosen uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_changed public.events[] := array(
    select b from unnest(p_before) b join public.events e on e.id = b.id
    where e.starts_at <> b.starts_at or e.venue_id <> b.venue_id);
  v_chosen_changed boolean := exists (select 1 from unnest(v_changed) c where c.id = p_chosen);
  v_was public.events;
  v_event public.events;
  v_waiting uuid[];
begin
  foreach v_was in array v_changed loop
    select * into strict v_event from public.events where id = v_was.id;

    v_waiting := array(
      select n.id from public.notifications n join private.notification_queue q on q.notification_id = n.id
      where n.event_id = v_event.id and n.type in ('event_created', 'event_restored', 'event_changed', 'player_invited')
        and q.done_at is null and q.leased_until is null);
    update private.notification_queue set expires_at = v_event.starts_at where notification_id = any (v_waiting);
    update public.notifications set payload = payload || private.event_payload(v_event) where id = any (v_waiting);

    if v_was.id = p_chosen or not v_chosen_changed then
      perform private.notify(
        array(
          select p.user_id from private.event_people(v_event) p
          where p.user_id <> v_user
            and not exists (select 1 from public.notifications n where n.id = any (v_waiting) and n.type <> 'player_invited' and n.user_id = p.user_id)
            and (v_event.starts_at <> v_was.starts_at or p.status is distinct from 'not_going')),
        'event_changed', v_event, private.next_awake(private.clock()), v_event.starts_at,
        jsonb_build_object('was_starts_at', v_was.starts_at, 'weekly', v_was.id = p_chosen and cardinality(v_changed) > 1,
          'was_venue', (select name from public.venues where id = v_was.venue_id)));
    end if;

    -- Nothing to say to whoever made the change, or if the game is back to what people already knew.
    delete from public.notifications n
      where n.id = any (v_waiting) and n.type = 'event_changed' and (n.user_id = v_user
        or ((n.payload ->> 'was_starts_at')::timestamptz = v_event.starts_at and lower(n.payload ->> 'was_venue') = lower(n.payload ->> 'venue')));
  end loop;
end;
$$;

/* As in M2. The later games are deleted, and their alerts with them, so a player found for one of them gets
   an alert that isn't tied to the game: nobody else would tell them. */
create or replace function private.stop_series(p_event_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_now timestamptz := private.clock();
begin
  with told as (
    insert into public.notifications (user_id, type, team_id, payload, created_at)
      select g.user_id, 'event_cancelled', e.team_id, private.event_payload(e), v_now
      from public.events e join public.event_guests g on g.event_id = e.id
      where e.series_id = v_event.series_id and e.series_date > v_event.series_date and e.starts_at > now()
        and e.status = 'scheduled' and g.user_id is not null
      returning id, (payload ->> 'starts_at')::timestamptz as starts_at
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, private.next_awake(v_now), starts_at from told;
  update public.event_series set active = false where id = v_event.series_id;
  delete from public.events
    where series_id = v_event.series_id and series_date > v_event.series_date and starts_at > now();
  perform private.wake_sender();
end;
$$;

/* As in M2. A found player who is taken off the list is told. */
create or replace function private.remove_guest(p_guest_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_guest public.event_guests;
  v_event public.events;
  v_invite uuid;
begin
  select * into v_guest from public.event_guests where id = p_guest_id;
  if v_guest.id is null then
    return; -- already gone
  end if;
  v_event := private.lock_event_as_member(v_guest.event_id);
  if v_event.starts_at <= now() then
    raise exception 'game_started' using errcode = 'P0001';
  end if;
  if v_guest.added_by is distinct from v_user and not exists (
    select 1 from public.teams where id = v_guest.team_id and v_user in (admin_id, captain_id)
  ) then
    raise exception 'not_your_guest' using errcode = '42501';
  end if;
  delete from public.event_guests where id = v_guest.id;
  if not found or v_guest.user_id is null then
    return;
  end if;
  update public.player_invites set status = 'removed', answered_at = private.clock()
    where event_id = v_event.id and user_id = v_guest.user_id returning id into v_invite;
  perform private.take_back_answer(v_invite, 'invite_accepted');
  perform private.notify(array[v_guest.user_id], 'invite_removed', v_event, private.next_awake(private.clock()), v_event.starts_at);
  perform private.wake_sender();
end;
$$;

-- ---------- a found player pays their own part ----------

/* A player found for the game this expense is about. */
create function private.was_found_for(p_event_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.event_guests where event_id = p_event_id and user_id = p_user_id) $$;

/* As in M5, and a found player counts too. */
create or replace function private.still_owes(p_expense public.expenses)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select s.user_id from public.expense_shares s
  where s.expense_id = p_expense.id and s.status = 'owed'
    and (exists (select 1 from public.team_members m where m.team_id = s.team_id and m.user_id = s.user_id)
      or private.was_found_for(p_expense.event_id, s.user_id));
$$;

/* As in M5, but only whoever paid gets the total: a found player only sees their own part. */
create or replace function private.notify_expense(p_users uuid[], p_type text, p_expense public.expenses, p_send_after timestamptz, p_about date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  with added as (
    insert into public.notifications (user_id, type, team_id, expense_id, payload, about, created_at)
      select u, p_type, p_expense.team_id, p_expense.id,
        jsonb_build_object('team', t.name, 'kind', e.kind, 'starts_at', e.starts_at, 'payer', p_expense.payer_name)
          || case when u = p_expense.paid_by then jsonb_build_object('total_cents', p_expense.total_cents)
            else jsonb_build_object('amount_cents', s.amount_cents, 'plays', s.plays, 'guests', s.guests) end,
        p_about, private.clock()
      from unnest(p_users) u
      join public.teams t on t.id = p_expense.team_id
      join public.events e on e.id = p_expense.event_id
      left join public.expense_shares s on s.expense_id = p_expense.id and s.user_id = u
      on conflict (user_id, expense_id, type, about) do nothing
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, p_send_after, p_send_after + interval '3 days' from added;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

/* As in M5. A found player with a part in it gets through too, to say "Já paguei". The functions that call
   this decide who may do the rest, and none of them lets a found player do more. */
create or replace function private.lock_expense(p_expense_id uuid)
returns public.expenses
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_expense public.expenses;
begin
  select * into v_expense from public.expenses where id = p_expense_id for update;
  if v_expense.id is null then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  perform 1 from public.team_members where team_id = v_expense.team_id and user_id = v_user for share;
  if not found and not (private.was_found_for(v_expense.event_id, v_user)
    and exists (select 1 from public.expense_shares where expense_id = v_expense.id and user_id = v_user)) then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  return v_expense;
end;
$$;

/* As in M5, and p_people can have players found for this game. */
create or replace function private.record_expense(p_event_id uuid, p_paid_by uuid, p_total_cents integer, p_people jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_event public.events := private.lock_event_as_member(p_event_id);
  v_expense public.expenses;
  v_heads integer;
begin
  if v_event.starts_at > v_now then
    raise exception 'game_not_started' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.expenses where event_id = v_event.id) then
    raise exception 'already_recorded' using errcode = 'P0001';
  end if;
  if p_paid_by is distinct from v_user and not private.is_staff(v_event.team_id, v_user) then
    raise exception 'not_staff' using errcode = '42501';
  end if;
  perform private.require_member(v_event.team_id, p_paid_by);
  if jsonb_typeof(p_people) is distinct from 'array' then
    raise exception 'bad_expense' using errcode = '23514';
  end if;

  select sum(coalesce(p.plays, false)::integer + coalesce(p.guests, 0)) into v_heads
    from jsonb_to_recordset(p_people) as p (user_id uuid, plays boolean, guests integer);
  -- Everyone's part is at least a cent.
  if p_total_cents is null or coalesce(v_heads, 0) = 0 or p_total_cents < v_heads
    or (select count(*) <> count(distinct p.user_id) from jsonb_to_recordset(p_people) as p (user_id uuid)) then
    raise exception 'bad_expense' using errcode = '23514';
  end if;
  -- Only people from this team, or who were when they answered, or who were found for this game.
  if exists (
    select 1 from jsonb_to_recordset(p_people) as p (user_id uuid)
    where not exists (select 1 from public.team_members m where m.team_id = v_event.team_id and m.user_id = p.user_id)
      and not exists (select 1 from public.rsvps r where r.event_id = v_event.id and r.user_id = p.user_id)
      and not exists (select 1 from public.event_guests g where g.event_id = v_event.id and p.user_id in (g.added_by, g.user_id))
  ) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if not exists (select 1 from jsonb_to_recordset(p_people) as p (user_id uuid) where p.user_id <> p_paid_by) then
    raise exception 'nobody_to_split' using errcode = 'P0001';
  end if;

  insert into public.expenses (team_id, event_id, total_cents, paid_by, payer_name, created_by, created_at)
    select v_event.team_id, v_event.id, p_total_cents, p_paid_by, display_name, v_user, v_now from public.profiles where id = p_paid_by
    returning * into v_expense;

  -- Each part is the difference between two rounded running totals, so they add up to the cent and nobody
  -- pays more than a cent above anyone else. The order changes from game to game, and so does who gets it.
  insert into public.expense_shares (expense_id, team_id, user_id, name, plays, guests, amount_cents, confirmed_at, changed_at)
    select v_expense.id, v_expense.team_id, x.user_id, pr.display_name, x.plays, x.guests,
      p_total_cents * x.upto / v_heads - p_total_cents * (x.upto - x.heads) / v_heads,
      case when x.user_id = p_paid_by then v_now end, v_now
    from (
      select h.*, sum(h.heads) over (order by md5(v_event.id::text || h.user_id::text), h.user_id)::integer as upto
      from (
        select p.user_id, coalesce(p.plays, false) as plays, coalesce(p.guests, 0) as guests, coalesce(p.plays, false)::integer + coalesce(p.guests, 0) as heads
        from jsonb_to_recordset(p_people) as p (user_id uuid, plays boolean, guests integer)
      ) h
    ) x
    join public.profiles pr on pr.id = x.user_id;

  perform private.notify_expense(
    array(
      select u from (select private.still_owes(v_expense) union select p_paid_by) as t (u) where u <> v_user),
    'expense_created', v_expense, private.next_awake(v_now));
  perform private.wake_sender();
  return v_expense.id;
end;
$$;

/* What a found player owes or has paid: their own part of each game, and nothing about the others'. */
create function private.my_guest_payments()
returns table (expense_id uuid, event_id uuid, team text, kind text, starts_at timestamptz, venue text, payer text, amount_cents integer, status text)
language sql stable security definer set search_path = ''
as $$
  select x.id, e.id, t.name, e.kind, e.starts_at, v.name, x.payer_name, s.amount_cents, s.status
  from public.expense_shares s
  join public.expenses x on x.id = s.expense_id
  join public.events e on e.id = x.event_id
  join public.teams t on t.id = e.team_id
  join public.venues v on v.id = e.venue_id
  where s.user_id = (select auth.uid()) and private.was_found_for(e.id, s.user_id)
    and not exists (select 1 from public.team_members m where m.team_id = e.team_id and m.user_id = s.user_id)
  order by e.starts_at desc, x.id
  limit 50;
$$;

-- ---------- the sender ----------

/* As in M5, and now:
   - an invite that was answered or closed meanwhile isn't sent;
   - emails only go to the team. Someone from outside never gets one, whatever a team does. */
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
        when n.type in ('reminder_first', 'reminder_last', 'reminder_manual') then
          exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = n.user_id and r.status is not null)
        when n.type = 'players_missing' then private.players_going(e.id) >= e.min_players
        when n.type = 'player_invited' then
          not exists (select 1 from public.player_invites i where i.event_id = e.id and i.user_id = n.user_id and i.status = 'pending')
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

  with ready as (
    select n.id, n.type, n.event_id, n.poll_id, n.expense_id, n.payload, n.created_at, d.devices,
      greatest(60, least(259200, extract(epoch from q.expires_at - v_now)))::integer as ttl,
      case when d.devices is null and p.email_alerts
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
      'devices', coalesce(devices, '[]'), 'email', email)) into v_items
    from numbered where devices is not null or (email is not null and email_number <= v_emails_left);

  -- The rest only shows up in the bell.
  update private.notification_queue q set done_at = v_now, leased_until = null, outcome = 'inbox'
    where q.notification_id = any (v_ids)
      and not exists (select 1 from jsonb_array_elements(v_items) i where (i ->> 'id')::uuid = q.notification_id);

  return jsonb_build_object('vapid_public', private.secret('vapid_public'), 'vapid_private', private.secret('vapid_private'),
    'items', coalesce(v_items, '[]'));
end;
$$;

-- ---------- what the app can call ----------

create function public.save_match_area(p_area text, p_lat numeric, p_lon numeric) returns void
  language sql set search_path = '' as $$ select private.save_match_area(p_area, p_lat, p_lon) $$;
create function public.save_match_settings(p_open boolean, p_max_distance_km integer, p_days integer[], p_adult boolean default false) returns void
  language sql set search_path = '' as $$ select private.save_match_settings(p_open, p_max_distance_km, p_days, p_adult) $$;
create function public.forget_match_area() returns void
  language sql set search_path = '' as $$ select private.forget_match_area() $$;
create function public.set_pitch_location(p_venue_id uuid, p_lat numeric, p_lon numeric) returns void
  language sql set search_path = '' as $$ select private.set_pitch_location(p_venue_id, p_lat, p_lon) $$;
create function public.find_players(p_event_id uuid, p_radius_km integer)
  returns table (user_id uuid, name text, "position" text, games integer, up_to_km integer)
  language sql set search_path = '' as $$ select * from private.find_players(p_event_id, p_radius_km) $$;
create function public.invite_players(p_event_id uuid, p_user_ids uuid[]) returns integer
  language sql set search_path = '' as $$ select private.invite_players(p_event_id, p_user_ids) $$;
create function public.my_game_invites()
  returns table (event_id uuid, status text, invited_by text, team text, kind text, starts_at timestamptz, ends_at timestamptz,
    cancelled boolean, venue text, address text, lat numeric, lon numeric, each_cents integer, going integer, min_players integer)
  language sql stable set search_path = '' as $$ select * from private.my_game_invites() $$;
create function public.answer_player_invite(p_event_id uuid, p_accept boolean) returns text
  language sql set search_path = '' as $$ select private.answer_player_invite(p_event_id, p_accept) $$;
create function public.my_guest_payments()
  returns table (expense_id uuid, event_id uuid, team text, kind text, starts_at timestamptz, venue text, payer text, amount_cents integer, status text)
  language sql stable set search_path = '' as $$ select * from private.my_guest_payments() $$;

-- ---------- grants ----------

revoke all on public.player_locations, public.player_invites from anon, authenticated, service_role;
revoke all on private.player_searches from public, anon, authenticated, service_role;
grant select on public.player_locations, public.player_invites to authenticated;
-- Not player_locations: nothing outside the database needs to know where people live.
grant select, insert, update, delete on public.player_invites to service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.save_match_area(text, numeric, numeric), private.save_match_settings(boolean, integer, integer[], boolean),
  private.forget_match_area(), private.set_pitch_location(uuid, numeric, numeric),
  private.find_players(uuid, integer), private.invite_players(uuid, uuid[]),
  private.my_game_invites(), private.answer_player_invite(uuid, boolean), private.my_guest_payments(),
  public.save_match_area(text, numeric, numeric), public.save_match_settings(boolean, integer, integer[], boolean),
  public.forget_match_area(), public.set_pitch_location(uuid, numeric, numeric),
  public.find_players(uuid, integer), public.invite_players(uuid, uuid[]),
  public.my_game_invites(), public.answer_player_invite(uuid, boolean), public.my_guest_payments()
  to authenticated;
