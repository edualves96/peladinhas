-- M2: pitches, games and trainings (one-off or weekly), answers and guests.
--
-- Same shape as M1: the app only reads these tables, and every change goes through a function that
-- checks who is asking. Dates arrive as a day and an hour and become a moment here, always in
-- Portugal mainland time, so "quinta às 21:00" stays 21:00 when the clocks change.

create extension if not exists pg_cron with schema pg_catalog;

-- ---------- tables ----------

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  address text not null default '' check (char_length(address) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, id)
);
comment on table public.venues is 'The pitches a team plays on, typed by the captain. The exact map point arrives with "find a player" (M6).';
create unique index venues_team_name_idx on public.venues (team_id, lower(name));

create table public.event_series (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('game', 'training')),
  starts_on date not null,
  start_time time not null,
  duration_minutes smallint not null check (duration_minutes between 15 and 480),
  venue_id uuid not null,
  min_players smallint not null check (min_players between 2 and 30),
  cost_cents integer not null check (cost_cents between 0 and 100000),
  deadline_hours smallint not null check (deadline_hours between 0 and 168),
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, id),
  -- The team is part of the key, so a game can never point at another team's pitch.
  foreign key (team_id, venue_id) references public.venues (team_id, id)
);
comment on table public.event_series is 'A weekly game or training. The weekday is the weekday of starts_on. Each occurrence is a row in events.';
create index event_series_venue_idx on public.event_series (team_id, venue_id);
create index event_series_created_by_idx on public.event_series (created_by);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  series_id uuid,
  -- The day the series meant. It stays put when one game moves, so the daily job doesn't make it again.
  series_date date,
  kind text not null check (kind in ('game', 'training')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue_id uuid not null,
  min_players smallint not null check (min_players between 2 and 30),
  cost_cents integer not null check (cost_cents between 0 and 100000),
  deadline_hours smallint not null check (deadline_hours between 0 and 168),
  rsvp_deadline timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, team_id),
  unique (series_id, series_date),
  check ((series_id is null) = (series_date is null)),
  check (ends_at > starts_at),
  check (rsvp_deadline <= starts_at),
  foreign key (team_id, series_id) references public.event_series (team_id, id),
  foreign key (team_id, venue_id) references public.venues (team_id, id)
);
comment on table public.events is 'One game or training on one day.';
create index events_team_starts_idx on public.events (team_id, starts_at);
create index events_series_idx on public.events (team_id, series_id);
create index events_venue_idx on public.events (team_id, venue_id);
create index events_created_by_idx on public.events (created_by);

create table public.rsvps (
  event_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null,
  -- Empty when someone takes their answer back. The row stays, so an older answer can't return.
  status text check (status in ('going', 'maybe', 'not_going')),
  answered_at timestamptz not null,
  late boolean not null default false,
  primary key (event_id, user_id),
  foreign key (event_id, team_id) references public.events (id, team_id) on delete cascade
);
comment on table public.rsvps is 'Each member''s answer for each game. answered_at is when they tapped, which can be before the answer arrived.';
create index rsvps_user_idx on public.rsvps (user_id);

create table public.event_guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  team_id uuid not null,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (event_id, team_id) references public.events (id, team_id) on delete cascade
);
comment on table public.event_guests is 'People playing one game without being in the team. They count as going, never toward the member limit.';
create index event_guests_event_idx on public.event_guests (event_id, team_id);
create index event_guests_added_by_idx on public.event_guests (added_by);

create trigger venues_set_updated_at before update on public.venues
  for each row execute function private.set_updated_at();
create trigger event_series_set_updated_at before update on public.event_series
  for each row execute function private.set_updated_at();
create trigger events_set_updated_at before update on public.events
  for each row execute function private.set_updated_at();

-- ---------- who can see what: the whole team, and nobody else ----------

alter table public.venues enable row level security;
alter table public.event_series enable row level security;
alter table public.events enable row level security;
alter table public.rsvps enable row level security;
alter table public.event_guests enable row level security;

create policy "venues: members read" on public.venues
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "event_series: members read" on public.event_series
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "events: members read" on public.events
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "rsvps: members read" on public.rsvps
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "event_guests: members read" on public.event_guests
  for select to authenticated using (team_id in (select private.my_team_ids()));

-- ---------- helpers ----------

create function private.lisbon_time(p_date date, p_time time)
returns timestamptz
language sql stable set search_path = ''
as $$ select (p_date + p_time) at time zone 'Europe/Lisbon' $$;

create function private.lisbon_today()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Lisbon')::date $$;

/* When answers close. If that moment has already gone by, a new game stays open until it starts,
   and a game being changed keeps the deadline people were told. */
create function private.deadline_for(p_starts_at timestamptz, p_hours integer, p_current timestamptz default null)
returns timestamptz
language sql stable set search_path = ''
as $$
  select case
    when p_starts_at - make_interval(hours => p_hours) > now() then p_starts_at - make_interval(hours => p_hours)
    else least(p_current, p_starts_at) -- least() skips an empty value
  end;
$$;

/* Refuses anyone who isn't the captain or admin. Locks the team, so two of them can't change its games at once. */
create function private.lock_team_as_staff(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  perform 1 from public.teams where id = p_team_id and v_user in (admin_id, captain_id) for no key update;
  if not found then
    raise exception 'not_staff' using errcode = '42501';
  end if;
end;
$$;

/* A game the captain or admin is about to change. */
create function private.lock_event_as_staff(p_event_id uuid)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event_id;
  if v_event.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  perform private.lock_team_as_staff(v_event.team_id);
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  if v_event.starts_at <= now() then
    raise exception 'game_started' using errcode = 'P0001';
  end if;
  return v_event;
end;
$$;

/* A game a member is about to answer or bring a guest to. The lock keeps it, and their place in the
   team, from changing halfway. Someone outside the team gets the same reply as for a game that doesn't exist. */
create function private.lock_event_as_member(p_event_id uuid)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is not null then
    perform 1 from public.team_members where team_id = v_event.team_id and user_id = v_user for share;
  end if;
  if v_event.id is null or not found then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  if v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  end if;
  return v_event;
end;
$$;

/* The team's pitch with this name, with the address as just typed. Created the first time. */
create function private.save_venue(p_team_id uuid, p_name text, p_address text)
returns uuid
language sql security definer set search_path = ''
as $$
  insert into public.venues (team_id, name, address)
    values (p_team_id, btrim(p_name), btrim(coalesce(p_address, '')))
    on conflict (team_id, lower(name)) do update set name = excluded.name, address = excluded.address
    returning id;
$$;

create function private.check_start(p_date date, p_time time)
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if p_date is null or p_time is null or private.lisbon_time(p_date, p_time) <= now()
    or p_date > private.lisbon_today() + 366 then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
end;
$$;

/* Makes sure the next 4 weeks of a series exist, or of every series when none is given. Running it
   again changes nothing. A series that starts later than that gets its first game. */
create function private.create_series_events(p_series_id uuid, p_today date)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.events (team_id, series_id, series_date, kind, starts_at, ends_at, venue_id,
    min_players, cost_cents, deadline_hours, rsvp_deadline, created_by)
  select s.team_id, s.id, d.day, s.kind, t.starts_at, t.starts_at + make_interval(mins => s.duration_minutes), s.venue_id,
    s.min_players, s.cost_cents, s.deadline_hours, private.deadline_for(t.starts_at, s.deadline_hours), s.created_by
  from public.event_series s
  cross join lateral generate_series(
    greatest(0, (p_today - s.starts_on + 6) / 7),
    greatest(0, (p_today + 27 - s.starts_on) / 7)) as week
  cross join lateral (select s.starts_on + 7 * week as day) d
  cross join lateral (select private.lisbon_time(d.day, s.start_time) as starts_at) t
  where s.active and (p_series_id is null or s.id = p_series_id) and t.starts_at > now()
  on conflict (series_id, series_date) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- the captain and admin: create, change, cancel ----------

/* Returns the game on that day. A weekly one also gets the following weeks. */
create function private.create_event(
  p_team_id uuid, p_kind text, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_weekly boolean)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_starts_at timestamptz := private.lisbon_time(p_date, p_time);
  v_venue uuid;
  v_series uuid;
  v_event uuid;
begin
  perform private.lock_team_as_staff(p_team_id);
  perform private.check_start(p_date, p_time);
  if (select count(*) from public.events where team_id = p_team_id and starts_at > now()) >= 60 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  v_venue := private.save_venue(p_team_id, p_venue, p_address);

  if p_weekly then
    insert into public.event_series (team_id, kind, starts_on, start_time, duration_minutes, venue_id,
        min_players, cost_cents, deadline_hours, created_by)
      values (p_team_id, p_kind, p_date, p_time, p_duration_minutes, v_venue, p_min_players, p_cost_cents, p_deadline_hours, v_user)
      returning id into v_series;
    perform private.create_series_events(v_series, private.lisbon_today());
    select id into strict v_event from public.events where series_id = v_series and series_date = p_date;
    return v_event;
  end if;

  insert into public.events (team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, created_by)
    values (p_team_id, p_kind, v_starts_at, v_starts_at + make_interval(mins => p_duration_minutes), v_venue,
      p_min_players, p_cost_cents, p_deadline_hours, private.deadline_for(v_starts_at, p_deadline_hours), v_user)
    returning id into v_event;
  return v_event;
end;
$$;

/* Changes one game ('one'), or that game and the ones after it ('next'). Answers are kept.
   'next' ends the series and moves those games to a new one, so past games keep what they had. */
create function private.update_event(
  p_event_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_scope text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_venue uuid;
  v_series uuid;
begin
  if v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  end if;
  perform private.check_start(p_date, p_time);
  v_venue := private.save_venue(v_event.team_id, p_venue, p_address);

  if p_scope = 'next' and exists (select 1 from public.event_series where id = v_event.series_id and active) then
    update public.event_series set active = false where id = v_event.series_id;
    insert into public.event_series (team_id, kind, starts_on, start_time, duration_minutes, venue_id,
        min_players, cost_cents, deadline_hours, created_by)
      values (v_event.team_id, v_event.kind, p_date, p_time, p_duration_minutes, v_venue,
        p_min_players, p_cost_cents, p_deadline_hours, private.require_user())
      returning id into v_series;
    -- The day moves together with the game. Otherwise the daily job would add a second one beside it.
    update public.events e
      set series_id = v_series, series_date = n.day, starts_at = n.starts_at,
        ends_at = n.starts_at + make_interval(mins => p_duration_minutes), venue_id = v_venue,
        min_players = p_min_players, cost_cents = p_cost_cents, deadline_hours = p_deadline_hours,
        rsvp_deadline = private.deadline_for(n.starts_at, p_deadline_hours, e.rsvp_deadline)
      from (
        select x.id, d.day, private.lisbon_time(d.day, p_time) as starts_at
        from public.events x
        cross join lateral (select p_date + (x.series_date - v_event.series_date) as day) d
        where x.series_id = v_event.series_id and x.series_date >= v_event.series_date and x.starts_at > now()
      ) n
      where e.id = n.id;
    perform private.create_series_events(v_series, private.lisbon_today());
  else
    update public.events e
      set starts_at = n.starts_at, ends_at = n.starts_at + make_interval(mins => p_duration_minutes), venue_id = v_venue,
        min_players = p_min_players, cost_cents = p_cost_cents, deadline_hours = p_deadline_hours,
        rsvp_deadline = private.deadline_for(n.starts_at, p_deadline_hours, e.rsvp_deadline)
      from (select private.lisbon_time(p_date, p_time) as starts_at) n
      where e.id = v_event.id;
  end if;

  -- With more time to answer, some answers stop being late. A change never makes one late.
  update public.rsvps r set late = false
    from public.events e
    where r.event_id = e.id and r.late and r.answered_at <= e.rsvp_deadline
      and (e.id = v_event.id or e.series_id = v_series);
end;
$$;

create function private.set_event_cancelled(p_event_id uuid, p_cancelled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
begin
  update public.events set status = case when p_cancelled then 'cancelled' else 'scheduled' end where id = v_event.id;
end;
$$;

/* "Deixar de repetir": keeps this game and deletes the ones after it. */
create function private.stop_series(p_event_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
begin
  update public.event_series set active = false where id = v_event.series_id;
  delete from public.events
    where series_id = v_event.series_id and series_date > v_event.series_date and starts_at > now();
end;
$$;

-- ---------- every member: answer and bring guests ----------

/* p_age_seconds is how long ago the player tapped, for answers given without signal. Using the age
   instead of the phone's clock means a phone with the wrong time can't win or lose by it.
   The newest answer wins. Returns the one that counts now. */
create function private.set_rsvp(p_event_id uuid, p_status text, p_age_seconds double precision)
returns table (status text, answered_at timestamptz, late boolean)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_event public.events := private.lock_event_as_member(p_event_id);
  v_user uuid := private.require_user();
  v_at timestamptz := greatest(v_event.created_at,
    now() - make_interval(secs => least(greatest(coalesce(p_age_seconds, 0), 0), 2592000)));
begin
  -- An answer given before the start still counts if it arrives during the game.
  if v_at >= v_event.starts_at or now() >= v_event.ends_at then
    raise exception 'game_started' using errcode = 'P0001';
  end if;
  insert into public.rsvps as r (event_id, user_id, team_id, status, answered_at, late)
    values (v_event.id, v_user, v_event.team_id, p_status, v_at, v_at > v_event.rsvp_deadline)
    on conflict (event_id, user_id) do update
    set status = excluded.status, answered_at = excluded.answered_at, late = excluded.late
    where r.answered_at <= excluded.answered_at;
  return query select r.status, r.answered_at, r.late from public.rsvps r where r.event_id = v_event.id and r.user_id = v_user;
end;
$$;

create function private.add_guest(p_event_id uuid, p_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_member(p_event_id);
  v_guest uuid;
begin
  if v_event.starts_at <= now() then
    raise exception 'game_started' using errcode = 'P0001';
  end if;
  if (select count(*) from public.event_guests where event_id = v_event.id) >= 20 then
    raise exception 'too_many_guests' using errcode = 'P0001';
  end if;
  insert into public.event_guests (event_id, team_id, name, added_by)
    values (v_event.id, v_event.team_id, btrim(p_name), private.require_user())
    returning id into v_guest;
  return v_guest;
end;
$$;

/* The captain, the admin, or whoever added the guest. */
create function private.remove_guest(p_guest_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_guest public.event_guests;
  v_event public.events;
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
end;
$$;

/* Someone who leaves the team no longer counts for games that haven't started. Past answers stay. */
create function private.forget_upcoming_rsvps()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.rsvps r using public.events e
    where r.event_id = e.id and r.team_id = old.team_id and r.user_id = old.user_id and e.starts_at > now();
  return null;
end;
$$;

create trigger team_members_forget_upcoming_rsvps
  after delete on public.team_members
  for each row execute function private.forget_upcoming_rsvps();

-- ---------- what the app can call ----------

create function public.create_event(
  p_team_id uuid, p_kind text, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_weekly boolean) returns uuid
  language sql set search_path = '' as $$
    select private.create_event(p_team_id, p_kind, p_date, p_time, p_duration_minutes, p_venue, p_address,
      p_min_players, p_cost_cents, p_deadline_hours, p_weekly) $$;
create function public.update_event(
  p_event_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_scope text) returns void
  language sql set search_path = '' as $$
    select private.update_event(p_event_id, p_date, p_time, p_duration_minutes, p_venue, p_address,
      p_min_players, p_cost_cents, p_deadline_hours, p_scope) $$;
create function public.set_event_cancelled(p_event_id uuid, p_cancelled boolean) returns void
  language sql set search_path = '' as $$ select private.set_event_cancelled(p_event_id, p_cancelled) $$;
create function public.stop_series(p_event_id uuid) returns void
  language sql set search_path = '' as $$ select private.stop_series(p_event_id) $$;
create function public.set_rsvp(p_event_id uuid, p_status text, p_age_seconds double precision default 0)
  returns table (status text, answered_at timestamptz, late boolean)
  language sql set search_path = '' as $$ select * from private.set_rsvp(p_event_id, p_status, p_age_seconds) $$;
create function public.add_guest(p_event_id uuid, p_name text) returns uuid
  language sql set search_path = '' as $$ select private.add_guest(p_event_id, p_name) $$;
create function public.remove_guest(p_guest_id uuid) returns void
  language sql set search_path = '' as $$ select private.remove_guest(p_guest_id) $$;

-- ---------- grants ----------

revoke all on public.venues, public.event_series, public.events, public.rsvps, public.event_guests
  from anon, authenticated, service_role;
grant select on public.venues, public.event_series, public.events, public.rsvps, public.event_guests to authenticated;
grant select, insert, update, delete
  on public.venues, public.event_series, public.events, public.rsvps, public.event_guests to service_role;

-- New functions start out callable by everyone (PUBLIC). M1's functions keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.create_event(uuid, text, date, time, integer, text, text, integer, integer, integer, boolean),
  private.update_event(uuid, date, time, integer, text, text, integer, integer, integer, text),
  private.set_event_cancelled(uuid, boolean), private.stop_series(uuid),
  private.set_rsvp(uuid, text, double precision), private.add_guest(uuid, text), private.remove_guest(uuid),
  public.create_event(uuid, text, date, time, integer, text, text, integer, integer, integer, boolean),
  public.update_event(uuid, date, time, integer, text, text, integer, integer, integer, text),
  public.set_event_cancelled(uuid, boolean), public.stop_series(uuid),
  public.set_rsvp(uuid, text, double precision), public.add_guest(uuid, text), public.remove_guest(uuid)
  to authenticated;

-- ---------- every night: keep 4 weeks of games ahead ----------

select cron.schedule('create-weekly-games', '10 3 * * *',
  $$ select private.create_series_events(null, private.lisbon_today()) $$);
