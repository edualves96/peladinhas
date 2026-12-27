-- M10: matches between teams, part 1 (docs/MATCHES.md).
--
-- A match is two linked games, one in each team. Answers, guests, reminders and payments go on working as they do
-- for any game, and each team still only reads its own rows. What the two share is here, where the app can't read
-- it: event_matches() shows each team what it may know about the other.
-- A match is linked when both games exist. Nothing else stores that, so it can't go out of step.

create table private.matches (
  id uuid primary key default gen_random_uuid(),
  -- The link the other team opens: /desafio/<code>.
  code text not null unique default private.new_invite_code(),
  -- Home is whoever challenged. The other one is empty until a team accepts, and either is once its team is deleted.
  home_team_id uuid references public.teams (id) on delete set null,
  away_team_id uuid references public.teams (id) on delete set null,
  -- What the captain typed until someone accepts, and what's left of a team that was deleted.
  home_name text not null check (char_length(btrim(home_name)) between 2 and 40),
  away_name text not null check (char_length(btrim(away_name)) between 2 and 40),
  -- A team picked from the list, until it answers. Nobody else gets an alert.
  invited_team_id uuid references public.teams (id) on delete set null,
  declined boolean not null default false,
  -- Who called it off, after both teams had it.
  cancelled_by_home boolean,
  -- One open change at a time, waiting for the other team. Without a pitch, the pitch stays.
  proposal_id uuid,
  proposed_by_home boolean,
  proposed_starts_at timestamptz,
  proposed_ends_at timestamptz,
  proposed_venue text,
  proposed_address text,
  created_at timestamptz not null default now(),
  check (num_nulls(proposal_id, proposed_by_home, proposed_starts_at, proposed_ends_at) in (0, 4)),
  check (num_nulls(proposed_venue, proposed_address) = 0 or (proposed_venue is null and proposed_address is null)),
  check (proposal_id is not null or proposed_venue is null)
);
create index matches_home_idx on private.matches (home_team_id);
create index matches_away_idx on private.matches (away_team_id);
create index matches_invited_idx on private.matches (invited_team_id);
alter table private.matches enable row level security;

alter table public.events
  add column match_id uuid references private.matches (id),
  add constraint events_match_id_team_id_key unique (match_id, team_id);

-- A challenge isn't about a game of the team that gets it, so it points to the match.
alter table public.notifications add column match_id uuid references private.matches (id) on delete cascade;
create index notifications_match_idx on public.notifications (match_id);
alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed',
    'sides_confirmed', 'sides_outdated',
    'plan_trial_ending', 'plan_ending', 'plan_paused', 'plan_requested', 'plan_activated',
    'match_challenged', 'match_accepted', 'match_declined', 'match_change_proposed', 'match_change_declined', 'match_left'));

-- ---------- helpers ----------

/* The other team in a game, by the name it has now. Null when the game isn't a match. */
create function private.opponent_name(p_event public.events)
returns text
language sql stable security definer set search_path = ''
as $$
  select case when m.home_team_id = p_event.team_id then coalesce(a.name, m.away_name) else coalesce(h.name, m.home_name) end
  from private.matches m
  left join public.teams h on h.id = m.home_team_id
  left join public.teams a on a.id = m.away_team_id
  where m.id = p_event.match_id;
$$;

/* As in M3, and who it's against. */
create or replace function private.event_payload(p_event public.events)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('team', t.name, 'kind', p_event.kind, 'starts_at', p_event.starts_at, 'deadline', p_event.rsvp_deadline,
    'venue', v.name, 'going', private.players_going(p_event.id), 'min', p_event.min_players)
    || case when p_event.match_id is null then '{}'::jsonb else jsonb_build_object('opponent', private.opponent_name(p_event)) end
  from public.teams t, public.venues v
  where t.id = p_event.team_id and v.id = p_event.venue_id;
$$;

/* The captain and the admin of a team, without whoever is doing this. */
create function private.staff_to_tell(p_team_id uuid)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct s.id), '{}')
  from public.teams t cross join lateral unnest(array[t.admin_id, t.captain_id]) as s (id)
  where t.id = p_team_id and s.id is distinct from (select auth.uid());
$$;

/* Everything that changes a match starts here: first the match, then its teams, in the same order for everyone.
   That way two captains acting at the same moment wait for each other, and never both for each other. */
create function private.lock_match(p_match_id uuid, p_team_id uuid default null)
returns private.matches
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches;
begin
  select * into v_match from private.matches where id = p_match_id for update;
  if v_match.id is not null then
    perform 1 from public.teams where id in (v_match.home_team_id, v_match.away_team_id, p_team_id) order by id for no key update;
  end if;
  return v_match;
end;
$$;

/* The other team's game in the same match. Empty while nobody has accepted, and for any other game. */
create function private.other_event(p_event public.events)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_other public.events;
begin
  select * into v_other from public.events where match_id = p_event.match_id and id <> p_event.id for update;
  return v_other;
end;
$$;

/* A team's own copy of the other team's pitch. What it already has is never changed, only filled in. If it has another
   pitch with the same name somewhere else, the copy's name says whose it is: nobody may end up at the wrong place. */
create function private.share_venue(p_venue_id uuid, p_team_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_from public.venues;
  v_mine public.venues;
  v_name text;
begin
  select * into strict v_from from public.venues where id = p_venue_id;
  v_name := v_from.name;
  select * into v_mine from public.venues where team_id = p_team_id and lower(name) = lower(v_name) for update;
  if v_mine.address <> '' and v_from.address <> '' and lower(btrim(v_mine.address)) <> lower(btrim(v_from.address))
    or v_mine.lat is not null and v_from.lat is not null and private.distance_km(v_mine.lat, v_mine.lon, v_from.lat, v_from.lon) > 1 then
    select btrim(left(v_from.name, 57 - char_length(t.name))) || ' (' || t.name || ')' into v_name from public.teams t where t.id = v_from.team_id;
    insert into public.venues (team_id, name, address, lat, lon) values (p_team_id, v_name, v_from.address, v_from.lat, v_from.lon)
      on conflict (team_id, lower(name)) do update set address = excluded.address
      returning * into v_mine;
    update public.venues set lat = v_from.lat, lon = v_from.lon where id = v_mine.id;
    return v_mine.id;
  end if;
  if v_mine.id is null then
    insert into public.venues (team_id, name, address, lat, lon) values (p_team_id, v_name, v_from.address, v_from.lat, v_from.lon)
      returning * into v_mine;
  else
    update public.venues
      set address = case when address = '' then v_from.address else address end, lat = coalesce(lat, v_from.lat), lon = coalesce(lon, v_from.lon)
      where id = v_mine.id;
  end if;
  return v_mine.id;
end;
$$;

-- ---------- challenging ----------

/* Teams this one has already had a match with, latest first. Only for its captain and admin. */
create function private.past_opponents(p_team_id uuid)
returns table (id uuid, name text, city text)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.city
  from (
    select case when m.home_team_id = p_team_id then m.away_team_id else m.home_team_id end as team_id, max(m.created_at) as latest
    from private.matches m where p_team_id in (m.home_team_id, m.away_team_id) group by 1
  ) o
  join public.teams t on t.id = o.team_id
  where private.is_staff(p_team_id, (select auth.uid()))
  order by o.latest desc limit 20;
$$;

/* What a picked team is told about a challenge. */
create function private.challenge_payload(p_match_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('team', i.name, 'opponent', t.name, 'kind', e.kind, 'starts_at', e.starts_at, 'venue', v.name, 'code', m.code)
  from private.matches m
  join public.teams i on i.id = m.invited_team_id
  join public.events e on e.match_id = m.id
  join public.teams t on t.id = e.team_id
  join public.venues v on v.id = e.venue_id
  where m.id = p_match_id;
$$;

/* Who a match nobody has accepted yet is against: a name, or a team picked from the list, whose captain and admin
   are told. The same one again changes nothing. */
create function private.set_opponent(p_match_id uuid, p_team_id uuid, p_name text, p_opponent_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches;
  v_name text := btrim(p_name);
  v_now timestamptz := private.clock();
begin
  select * into strict v_match from private.matches where id = p_match_id for update;
  if p_opponent_id is not null then
    -- Only teams that once said yes to this one, or the other way round. Nobody else can be bothered with alerts.
    if p_opponent_id = p_team_id or not exists (
      select 1 from private.matches m
      where (m.home_team_id = p_team_id and m.away_team_id = p_opponent_id) or (m.home_team_id = p_opponent_id and m.away_team_id = p_team_id)
    ) then
      raise exception 'bad_opponent' using errcode = 'P0001';
    end if;
    if v_match.invited_team_id = p_opponent_id then
      return;
    end if;
    if (select count(*) from private.matches m join public.events e on e.match_id = m.id
        where m.invited_team_id = p_opponent_id and e.team_id = p_team_id and e.status = 'scheduled' and e.starts_at > v_now) >= 3 then
      raise exception 'too_many_challenges' using errcode = 'P0001';
    end if;
    select name into strict v_name from public.teams where id = p_opponent_id;
  elsif v_name = (case when v_match.home_team_id = p_team_id then v_match.away_name else v_match.home_name end) then
    return;
  end if;

  update private.matches
    set home_name = case when home_team_id = p_team_id then home_name else v_name end,
      away_name = case when home_team_id = p_team_id then v_name else away_name end,
      invited_team_id = p_opponent_id, declined = false
    where id = p_match_id;
  -- Whoever was asked before has nothing to answer any more.
  delete from public.notifications where match_id = p_match_id and type = 'match_challenged';
  if p_opponent_id is null then
    return;
  end if;
  with told as (
    insert into public.notifications (user_id, type, team_id, match_id, payload, created_at)
      select u, 'match_challenged', p_opponent_id, p_match_id, private.challenge_payload(p_match_id), v_now
      from unnest(private.staff_to_tell(p_opponent_id)) u
      returning id, (payload ->> 'starts_at')::timestamptz as starts_at
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, private.next_awake(v_now), starts_at from told;
end;
$$;

/* "Contra outra equipa". The game is in the team right away, so its players can answer even if the other team never
   comes to 5aside. Never weekly. */
create function private.create_match(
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
  insert into private.matches (home_team_id, home_name, away_name) select id, name, btrim(p_opponent) from public.teams where id = p_team_id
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

-- ---------- answering a challenge ----------

/* What the other team is saying yes to. If any of it changes while the link is open, their yes was to something else. */
create function private.challenge_terms(p_event public.events)
returns text
language sql stable security definer set search_path = ''
as $$
  select md5(concat_ws('|', extract(epoch from p_event.starts_at), extract(epoch from p_event.ends_at), p_event.cost_cents, lower(v.name), lower(v.address)))
  from public.venues v where v.id = p_event.venue_id;
$$;

/* What a link shows. Once it's taken, cancelled or started, only that: the rest is between the two teams. */
create function private.challenge_preview(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_match private.matches;
  v_host public.events;
  v_mine jsonb;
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
  return v_mine || (
    select jsonb_build_object('state', 'open', 'terms', private.challenge_terms(v_host),
      'team', t.name, 'city', t.city, 'captain', p.display_name, 'starts_at', v_host.starts_at, 'ends_at', v_host.ends_at,
      'venue', v.name, 'address', v.address, 'cost_cents', v_host.cost_cents,
      -- The teams I can say yes for.
      'teams', (
        select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'invited', g.id is not distinct from v_match.invited_team_id)
          order by (g.id is not distinct from v_match.invited_team_id) desc, g.created_at), '[]')
        from public.teams g where v_user in (g.admin_id, g.captain_id) and g.id <> t.id),
      'plays_elsewhere', exists (select 1 from public.team_members m where m.user_id = v_user and m.team_id <> t.id))
    from public.teams t, public.venues v, public.profiles p
    where t.id = v_host.team_id and v.id = v_host.venue_id and p.id = t.captain_id);
end;
$$;

/* "Aceitar", with one of my teams. The first to do it gets the match. Doing it again just opens the game. */
create function private.accept_challenge(p_code text, p_team_id uuid, p_terms text)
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
      invited_team_id = null, declined = false,
      -- Left over from a team that was deleted.
      proposal_id = null, proposed_by_home = null, proposed_starts_at = null, proposed_ends_at = null, proposed_venue = null, proposed_address = null
    from public.teams t where m.id = v_match.id and t.id = p_team_id;
  delete from public.notifications where match_id = v_match.id and type = 'match_challenged' and team_id <> p_team_id;

  perform private.notify(array(select user_id from public.team_members where team_id = p_team_id and user_id <> v_user),
    'event_created', v_event, v_awake, v_event.starts_at, jsonb_build_object('weekly', false));
  perform private.notify(private.staff_to_tell(v_host.team_id), 'match_accepted', v_host, v_awake, v_host.starts_at);
  perform private.wake_sender();
  return v_event.id;
end;
$$;

/* "Recusar": only for a team that was picked from the list. The match stays open to others, and they can still change their mind. */
create function private.decline_challenge(p_code text, p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select id from private.matches where code = upper(btrim(p_code))), p_team_id);
  v_host public.events;
begin
  perform private.lock_team_as_staff(p_team_id);
  if v_match.invited_team_id is distinct from p_team_id or v_match.id is null then
    raise exception 'challenge_not_found' using errcode = 'P0001';
  end if;
  update private.matches set invited_team_id = null, declined = true where id = v_match.id;
  delete from public.notifications where match_id = v_match.id and type = 'match_challenged' and read_at is null;
  select * into strict v_host from public.events where match_id = v_match.id;
  if v_host.status = 'scheduled' and v_host.starts_at > now() then
    perform private.notify(private.staff_to_tell(v_host.team_id), 'match_declined', v_host, private.next_awake(private.clock()), v_host.starts_at);
    perform private.wake_sender();
  end if;
end;
$$;

/* Challenges to teams where I'm captain or admin, waiting for an answer. */
create function private.my_challenges()
returns table (code text, team_id uuid, team text, opponent text, starts_at timestamptz, venue text)
language sql stable security definer set search_path = ''
as $$
  select m.code, i.id, i.name, t.name, e.starts_at, v.name
  from public.teams i
  join private.matches m on m.invited_team_id = i.id
  join public.events e on e.match_id = m.id and e.status = 'scheduled' and e.starts_at > now()
  join public.teams t on t.id = e.team_id
  join public.venues v on v.id = e.venue_id
  where (select auth.uid()) in (i.admin_id, i.captain_id)
  order by e.starts_at;
$$;

create function private.read_challenge_notifications(p_code text)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = private.require_user() and read_at is null and match_id = (select id from private.matches where code = upper(btrim(p_code)));
$$;

-- ---------- what each team sees of the other ----------

/* The matches of one team from now on, or the one a game is part of. The other team shows its name, city, captain and how
   many are going, and nothing about who. The link and an open change are for my captain and admin. */
create function private.event_matches(p_team_id uuid, p_event_id uuid)
returns table (event_id uuid, match jsonb)
language sql stable security definer set search_path = ''
as $$
  select e.id, jsonb_build_object('opponent', private.opponent_name(e), 'linked', o.id is not null, 'city', t.city, 'captain', p.display_name)
    || case when o.id is null or e.status = 'cancelled' then '{}'::jsonb else jsonb_build_object('going', private.players_going(o.id)) end
    || case when o.id is null or e.status <> 'cancelled' then '{}'::jsonb
      else jsonb_build_object('cancelled_by_opponent', m.cancelled_by_home is distinct from (m.home_team_id is not distinct from e.team_id)) end
    || case when not s.staff or o.id is not null then '{}'::jsonb
      else jsonb_build_object('code', m.code, 'invited', m.invited_team_id, 'declined', m.declined) end
    || case when not s.staff or o.id is null or m.proposal_id is null or m.proposed_starts_at <= now() then '{}'::jsonb
      else jsonb_build_object('change', jsonb_build_object('id', m.proposal_id, 'mine', m.proposed_by_home = (m.home_team_id is not distinct from e.team_id),
        'starts_at', m.proposed_starts_at, 'ends_at', m.proposed_ends_at, 'venue', m.proposed_venue, 'address', m.proposed_address)) end
  from public.events e
  join private.matches m on m.id = e.match_id
  cross join lateral (select private.is_staff(e.team_id, (select auth.uid())) as staff) s
  left join public.events o on o.match_id = e.match_id and o.id <> e.id
  left join public.teams t on t.id = o.team_id
  left join public.profiles p on p.id = t.captain_id
  where exists (select 1 from public.team_members x where x.team_id = e.team_id and x.user_id = (select auth.uid()))
    and case when p_event_id is null then e.team_id = p_team_id and e.ends_at > now() else e.id = p_event_id end;
$$;

-- ---------- changing a match both teams have ----------

/* Whether what was typed is another pitch, and not the one the game has. */
create function private.is_other_venue(p_venue public.venues, p_name text, p_address text)
returns boolean
language sql immutable set search_path = ''
as $$ select lower(btrim(p_name)) <> lower(btrim(p_venue.name)) or lower(btrim(coalesce(p_address, ''))) <> lower(btrim(p_venue.address)) $$;

/* Moves one team's side of a match to what both agreed. As in update_event(), nobody's answer becomes late because of it. */
create function private.move_event(p_event public.events, p_starts_at timestamptz, p_ends_at timestamptz, p_venue_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.events
    set starts_at = p_starts_at, ends_at = p_ends_at, venue_id = p_venue_id,
      rsvp_deadline = private.deadline_for(p_starts_at, deadline_hours, rsvp_deadline)
    where id = p_event.id;
  update public.rsvps r set late = false from public.events e
    where e.id = p_event.id and r.event_id = e.id and r.late and r.answered_at <= e.rsvp_deadline;
  perform private.notify_changed(array[p_event], p_event.id);
end;
$$;

/* A game changes on its own, except for the day, the time and the pitch of a match the other team accepted: that's
   update_match(). The app from before M10 calls this one, and gets a refusal. */
create or replace function private.update_event(
  p_event_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_scope text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_venue uuid;
  v_series uuid;
  v_before public.events[];
begin
  if v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  end if;
  if (private.other_event(v_event)).id is not null and (private.lisbon_time(p_date, p_time) is distinct from v_event.starts_at
      or v_event.starts_at + make_interval(mins => p_duration_minutes) is distinct from v_event.ends_at
      or (select private.is_other_venue(v, p_venue, p_address) from public.venues v where v.id = v_event.venue_id)) then
    raise exception 'match_linked' using errcode = 'P0001';
  end if;
  perform private.check_start(p_date, p_time);
  v_venue := private.save_venue(v_event.team_id, p_venue, p_address);
  v_before := array(
    select e from public.events e
    where e.id = v_event.id or (p_scope = 'next' and e.series_id = v_event.series_id and e.series_date >= v_event.series_date
      and e.starts_at > now() and e.status = 'scheduled'));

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

  perform private.notify_changed(v_before, v_event.id);
  perform private.wake_sender();
end;
$$;

/* "Editar" on a match. The minimum, the price and the deadline are each team's own and change at once. While nobody
   accepted, so does everything else, and who it's against. After that, another day, time or pitch waits for the other
   team's yes, and takes the place of any change still waiting. Returns 'saved' or 'proposed'. */
create function private.update_match(
  p_event_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_opponent text, p_opponent_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_other public.events;
  v_venue public.venues;
  v_local timestamp := v_event.starts_at at time zone 'Europe/Lisbon';
  v_starts_at timestamptz := private.lisbon_time(p_date, p_time);
  v_ends_at timestamptz := v_starts_at + make_interval(mins => p_duration_minutes);
  v_moved boolean; -- to another pitch
  v_awake timestamptz := private.next_awake(private.clock());
begin
  if v_match.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  v_other := private.other_event(v_event);
  if v_other.id is null then
    perform private.update_event(p_event_id, p_date, p_time, p_duration_minutes, p_venue, p_address, p_min_players, p_cost_cents, p_deadline_hours, 'one');
    perform private.set_opponent(v_match.id, v_event.team_id, p_opponent, p_opponent_id);
    perform private.wake_sender();
    return 'saved';
  end if;

  select * into strict v_venue from public.venues where id = v_event.venue_id;
  perform private.update_event(p_event_id, v_local::date, v_local::time, (extract(epoch from v_event.ends_at - v_event.starts_at) / 60)::integer,
    v_venue.name, v_venue.address, p_min_players, p_cost_cents, p_deadline_hours, 'one');

  v_moved := private.is_other_venue(v_venue, p_venue, p_address);
  if v_starts_at = v_event.starts_at and v_ends_at = v_event.ends_at and not v_moved then
    return 'saved';
  end if;
  perform private.check_start(p_date, p_time);
  if v_ends_at <= v_starts_at or char_length(btrim(p_venue)) not between 2 and 60 or char_length(btrim(coalesce(p_address, ''))) > 160 then
    raise exception 'not_allowed' using errcode = '23514';
  elsif private.event_paused(v_event.team_id, v_starts_at) then
    raise exception 'team_paused' using errcode = 'P0001';
  end if;
  if v_match.proposal_id is not null and v_match.proposed_by_home = (v_match.home_team_id is not distinct from v_event.team_id)
    and v_match.proposed_starts_at = v_starts_at and v_match.proposed_ends_at = v_ends_at
    and (v_match.proposed_venue, v_match.proposed_address) is not distinct from
      (case when v_moved then btrim(p_venue) end, case when v_moved then btrim(coalesce(p_address, '')) end) then
    return 'proposed'; -- they already have it
  end if;

  update private.matches
    set proposal_id = gen_random_uuid(), proposed_by_home = (v_match.home_team_id is not distinct from v_event.team_id),
      proposed_starts_at = v_starts_at, proposed_ends_at = v_ends_at,
      proposed_venue = case when v_moved then btrim(p_venue) end, proposed_address = case when v_moved then btrim(coalesce(p_address, '')) end
    where id = v_match.id returning * into v_match;
  perform private.take_back(v_event.id, 'match_change_proposed'), private.take_back(v_other.id, 'match_change_proposed');
  perform private.notify(private.staff_to_tell(v_other.team_id), 'match_change_proposed', v_other, v_awake, least(v_other.starts_at, v_starts_at),
    jsonb_build_object('proposal', v_match.proposal_id, 'new_starts_at', v_starts_at, 'new_venue', coalesce(v_match.proposed_venue, v_venue.name)));
  perform private.wake_sender();
  return 'proposed';
end;
$$;

/* The other team's answer to an open change. It's about the one they saw: if it was replaced or taken back meanwhile,
   they look again. A yes moves both games, and each team hears about it as about any game that changes. */
create function private.answer_match_change(p_event_id uuid, p_proposal_id uuid, p_accept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_other public.events := private.other_event(v_event);
  v_venue uuid := v_event.venue_id;
  v_other_venue uuid := v_other.venue_id;
begin
  if v_other.id is null or v_event.status = 'cancelled' or v_match.proposal_id is distinct from p_proposal_id or p_proposal_id is null
    or v_match.proposed_by_home = (v_match.home_team_id is not distinct from v_event.team_id) or v_match.proposed_starts_at <= now() then
    raise exception 'match_changed' using errcode = 'P0001';
  end if;
  if p_accept and private.event_paused(v_event.team_id, v_match.proposed_starts_at) then
    raise exception 'team_paused' using errcode = 'P0001';
  elsif p_accept and private.event_paused(v_other.team_id, v_match.proposed_starts_at) then
    raise exception 'opponent_unavailable' using errcode = 'P0001';
  end if;

  update private.matches
    set proposal_id = null, proposed_by_home = null, proposed_starts_at = null, proposed_ends_at = null, proposed_venue = null, proposed_address = null
    where id = v_match.id;
  perform private.take_back(v_event.id, 'match_change_proposed');
  if p_accept then
    if v_match.proposed_venue is not null then
      v_other_venue := private.save_venue(v_other.team_id, v_match.proposed_venue, v_match.proposed_address);
      v_venue := private.share_venue(v_other_venue, v_event.team_id);
    end if;
    perform private.move_event(v_event, v_match.proposed_starts_at, v_match.proposed_ends_at, v_venue);
    perform private.move_event(v_other, v_match.proposed_starts_at, v_match.proposed_ends_at, v_other_venue);
  else
    perform private.notify(private.staff_to_tell(v_other.team_id), 'match_change_declined', v_other, private.next_awake(private.clock()), v_other.starts_at,
      jsonb_build_object('new_starts_at', v_match.proposed_starts_at,
        'new_venue', coalesce(v_match.proposed_venue, (select name from public.venues where id = v_other.venue_id))));
  end if;
  perform private.wake_sender();
end;
$$;

/* Whoever proposed a change takes it back. Nobody is told if the alert about it is still waiting. */
create function private.withdraw_match_change(p_event_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
begin
  if v_match.proposal_id is null then
    return;
  elsif v_match.proposed_by_home is distinct from (v_match.home_team_id is not distinct from v_event.team_id) then
    raise exception 'match_changed' using errcode = 'P0001';
  end if;
  update private.matches
    set proposal_id = null, proposed_by_home = null, proposed_starts_at = null, proposed_ends_at = null, proposed_venue = null, proposed_address = null
    where id = v_match.id;
  perform private.take_back((private.other_event(v_event)).id, 'match_change_proposed');
end;
$$;

-- ---------- calling it off ----------

/* One team's side of a game that is cancelled or put back on, with the alert. As it was in set_event_cancelled(). */
create function private.set_side_cancelled(p_event public.events, p_cancelled boolean, p_extra jsonb default '{}')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_user uuid := private.require_user();
  v_awake timestamptz := private.next_awake(private.clock());
  v_never_told uuid[];
begin
  update public.events set status = case when p_cancelled then 'cancelled' else 'scheduled' end
    where id = p_event.id returning * into v_event;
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
    v_event.starts_at, p_extra);
end;
$$;

/* As in M6. In a match both teams have, either one cancels it for both, and it stays cancelled: putting it back on
   would need the other team's yes, and that's a new challenge. */
create or replace function private.set_event_cancelled(p_event_id uuid, p_cancelled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_other public.events := private.other_event(v_event);
begin
  if (v_event.status = 'cancelled') = p_cancelled then
    return;
  end if;
  if v_other.id is not null then
    if not p_cancelled then
      raise exception 'match_cancelled' using errcode = 'P0001';
    end if;
    update private.matches
      set cancelled_by_home = (home_team_id is not distinct from v_event.team_id),
        proposal_id = null, proposed_by_home = null, proposed_starts_at = null, proposed_ends_at = null, proposed_venue = null, proposed_address = null
      where id = v_match.id;
    perform private.set_side_cancelled(v_other, true, '{"by_opponent": true}');
  end if;
  perform private.set_side_cancelled(v_event, p_cancelled);
  perform private.wake_sender();
end;
$$;

/* A team that is deleted leaves its matches. The other one keeps the game, as against a team that isn't on 5aside, and
   its captain and admin are told: they have to ask whether it's still on. */
create function private.leave_matches()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_other public.events;
begin
  for v_other in
    select o.* from public.events e join public.events o on o.match_id = e.match_id and o.id <> e.id
    where e.team_id = old.id and o.status = 'scheduled' and o.starts_at > now()
  loop
    perform private.notify(private.staff_to_tell(v_other.team_id), 'match_left', v_other, private.next_awake(private.clock()), v_other.starts_at);
  end loop;
  return old;
end;
$$;

create trigger teams_leave_matches before delete on public.teams for each row execute function private.leave_matches();

create function private.forget_empty_match()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.matches m where m.id = old.match_id and not exists (select 1 from public.events where match_id = m.id);
  return null;
end;
$$;

create trigger events_forget_empty_match after delete on public.events
  for each row when (old.match_id is not null) execute function private.forget_empty_match();

-- ---------- the sender ----------

/* As in M8, and a challenge or a change that was answered, replaced or taken back meanwhile isn't sent. */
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
        select 1 from private.matches m join public.events e on e.match_id = m.id
        where m.id = n.match_id and m.invited_team_id = n.team_id and e.status = 'scheduled' and e.starts_at > v_now)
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
  update public.notifications n set payload = n.payload || private.challenge_payload(n.match_id)
    where n.type = 'match_challenged' and n.id = any (v_ids);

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

-- ---------- what the app can call ----------

create function public.create_match(
  p_team_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_opponent text, p_opponent_id uuid default null)
  returns uuid language sql set search_path = ''
  as $$ select private.create_match(p_team_id, p_date, p_time, p_duration_minutes, p_venue, p_address, p_min_players, p_cost_cents, p_deadline_hours, p_opponent, p_opponent_id) $$;
create function public.update_match(
  p_event_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_opponent text, p_opponent_id uuid default null)
  returns text language sql set search_path = ''
  as $$ select private.update_match(p_event_id, p_date, p_time, p_duration_minutes, p_venue, p_address, p_min_players, p_cost_cents, p_deadline_hours, p_opponent, p_opponent_id) $$;
create function public.answer_match_change(p_event_id uuid, p_proposal_id uuid, p_accept boolean) returns void
  language sql set search_path = '' as $$ select private.answer_match_change(p_event_id, p_proposal_id, p_accept) $$;
create function public.withdraw_match_change(p_event_id uuid) returns void
  language sql set search_path = '' as $$ select private.withdraw_match_change(p_event_id) $$;
create function public.event_matches(p_team_id uuid default null, p_event_id uuid default null) returns table (event_id uuid, match jsonb)
  language sql stable set search_path = '' as $$ select * from private.event_matches(p_team_id, p_event_id) $$;
create function public.past_opponents(p_team_id uuid) returns table (id uuid, name text, city text)
  language sql stable set search_path = '' as $$ select * from private.past_opponents(p_team_id) $$;
create function public.challenge_preview(p_code text) returns jsonb
  language sql stable set search_path = '' as $$ select private.challenge_preview(p_code) $$;
create function public.accept_challenge(p_code text, p_team_id uuid, p_terms text) returns uuid
  language sql set search_path = '' as $$ select private.accept_challenge(p_code, p_team_id, p_terms) $$;
create function public.decline_challenge(p_code text, p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.decline_challenge(p_code, p_team_id) $$;
create function public.my_challenges() returns table (code text, team_id uuid, team text, opponent text, starts_at timestamptz, venue text)
  language sql stable set search_path = '' as $$ select * from private.my_challenges() $$;
create function public.read_challenge_notifications(p_code text) returns void
  language sql set search_path = '' as $$ select private.read_challenge_notifications(p_code) $$;

-- ---------- grants ----------

revoke all on private.matches from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.create_match(uuid, date, time, integer, text, text, integer, integer, integer, text, uuid),
  private.update_match(uuid, date, time, integer, text, text, integer, integer, integer, text, uuid),
  private.answer_match_change(uuid, uuid, boolean), private.withdraw_match_change(uuid), private.event_matches(uuid, uuid), private.past_opponents(uuid),
  private.challenge_preview(text), private.accept_challenge(text, uuid, text), private.decline_challenge(text, uuid), private.my_challenges(),
  private.read_challenge_notifications(text),
  public.create_match(uuid, date, time, integer, text, text, integer, integer, integer, text, uuid),
  public.update_match(uuid, date, time, integer, text, text, integer, integer, integer, text, uuid),
  public.answer_match_change(uuid, uuid, boolean), public.withdraw_match_change(uuid), public.event_matches(uuid, uuid), public.past_opponents(uuid),
  public.challenge_preview(text), public.accept_challenge(text, uuid, text), public.decline_challenge(text, uuid), public.my_challenges(),
  public.read_challenge_notifications(text)
  to authenticated;
