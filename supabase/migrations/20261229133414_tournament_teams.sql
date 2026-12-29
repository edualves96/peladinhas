-- M15: tournaments, part 3: money and teams. Which teams have paid the organiser, and the tournament's matches inside
-- the 5aside teams that play. See docs/TOURNAMENTS.md.

-- ---------- tables ----------

/* What each team pays the organiser, if they want to say. The money never goes through the app. */
alter table private.tournaments add column entry_cents integer check (entry_cents between 1 and 100000);
/* When the organiser wrote that this team has paid. */
alter table private.tournament_teams add column paid_at timestamptz;
/* team_id has been there since part 1, always empty. Now whoever accepted the invite can fill it in, once in each tournament. */
create unique index tournament_teams_linked_key on private.tournament_teams (tournament_id, team_id);

/* A day of a tournament, for one 5aside team that plays in it: one game, with one or more matches. People answer for the
   day, not for each match. private.sync_tournament_games() keeps these in step: nobody makes or changes them by hand.
   The day is still here if the team is taken out of the tournament, so that the game doesn't turn into an ordinary one. */
alter table public.events
  add column tournament_team_id uuid references private.tournament_teams (id) on delete set null,
  add column tournament_day date,
  add constraint events_tournament_day_check check (tournament_team_id is null or tournament_day is not null),
  add constraint events_tournament_key unique (tournament_team_id, team_id, tournament_day);

-- ---------- a tournament's games in the teams that play ----------

/* The days a team plays. Matches that won't happen because someone left don't count. */
create function private.tournament_days(p_entry_id uuid)
returns table (day date, starts_at timestamptz, ends_at timestamptz, to_play boolean)
language sql stable security definer set search_path = ''
as $$
  select private.lisbon_day(m.starts_at),
    -- For a team that comes in halfway through the day, it starts with what's still to come.
    coalesce(min(m.starts_at) filter (where m.starts_at > private.clock()), min(m.starts_at)),
    max(m.starts_at) + make_interval(mins => max(t.match_minutes)),
    bool_or(m.home_goals is null and m.starts_at > private.clock())
  from private.tournament_matches m join private.tournaments t on t.id = m.tournament_id
  where p_entry_id in (m.home_id, m.away_id) and not m.auto
  group by 1;
$$;

/* The tournament's pitch, in the team's own list. An address the team already has there never changes. */
create function private.tournament_venue(t private.tournaments, p_entry_id uuid, p_team_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(left(t.venue, 60));
  v_mine public.venues;
  v_id uuid;
begin
  select * into v_mine from public.venues where team_id = p_team_id and lower(name) = lower(v_name) for update;
  if v_mine.address <> '' and t.address <> '' and lower(btrim(v_mine.address)) <> lower(t.address)
    -- When it's only there because of this tournament, it's the organiser correcting the address.
    and (not exists (select 1 from public.events where venue_id = v_mine.id and tournament_team_id = p_entry_id)
      or exists (select 1 from public.events where venue_id = v_mine.id and tournament_team_id is distinct from p_entry_id)
      or exists (select 1 from public.event_series where venue_id = v_mine.id)) then
    v_name := btrim(left(t.venue, 40)) || ' (' || btrim(left(t.name, 17)) || ')';
  end if;
  insert into public.venues as v (team_id, name, address) values (p_team_id, v_name, t.address)
    on conflict (team_id, lower(name)) do update set address = case when excluded.address = '' then v.address else excluded.address end
    returning id into v_id;
  return v_id;
end;
$$;

/* Tells the team about games that came, went or came back, in one alert for each person, about the first that matters to
   them. What was still waiting to be sent is worked out again, so nobody hears of a game that has already gone.
   'batch' in the alert: all the games it speaks for. */
create function private.tell_tournament_games(p_entry_id uuid, p_team_id uuid, p_added uuid[], p_off uuid[], p_on uuid[], p_skip uuid, p_wait interval)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_awake timestamptz := private.next_awake(v_now);
  -- What people know, by game: 'none' if they never heard of it, or if it's 'on' or 'off'.
  v_known jsonb;
  v_batch uuid[];
  v_type text;
  v_first public.events;
  r record;
begin
  if cardinality(p_added || p_off || p_on) = 0 then
    return;
  end if;
  with back as (
    delete from public.notifications n using private.notification_queue q, public.events e
      where q.notification_id = n.id and e.id = n.event_id and e.tournament_team_id = p_entry_id and e.team_id = p_team_id
        and n.type in ('event_created', 'event_cancelled', 'event_restored') and q.done_at is null and q.leased_until is null
      returning n.type, n.payload
  )
  select coalesce((select jsonb_object_agg(x, 'none'::text) from unnest(p_added) x), '{}') || coalesce((select jsonb_object_agg(x, 'on'::text) from unnest(p_off) x), '{}')
      || coalesce((select jsonb_object_agg(x, 'off'::text) from unnest(p_on) x), '{}')
      || coalesce((select jsonb_object_agg(g.id, case back.type when 'event_created' then 'none' when 'event_cancelled' then 'on' else 'off' end)
        from back cross join lateral jsonb_array_elements_text(back.payload -> 'batch') g (id)), '{}')
    into v_known;

  -- It came and went before anyone heard of it.
  delete from public.events e where v_known ->> e.id::text = 'none' and e.status = 'cancelled'
    and not exists (select 1 from public.rsvps where event_id = e.id) and not exists (select 1 from public.event_guests where event_id = e.id)
    and not exists (select 1 from public.player_invites where event_id = e.id) and not exists (select 1 from public.expenses where event_id = e.id);

  foreach v_type in array array['event_cancelled', 'event_restored', 'event_created'] loop
    v_batch := array(
      select e.id from public.events e
      where v_known ? e.id::text and e.starts_at > v_now and case v_type
        when 'event_cancelled' then e.status = 'cancelled' and v_known ->> e.id::text <> 'off'
        when 'event_restored' then e.status = 'scheduled' and v_known ->> e.id::text = 'off'
        else e.status = 'scheduled' and v_known ->> e.id::text = 'none' end);
    for r in
      select array_agg(u.user_id) as users, u.games from (
        select p.user_id, array_agg(e.id order by e.starts_at) as games
        from public.events e cross join lateral private.event_people(e) p
        where e.id = any (v_batch) and p.status is distinct from 'not_going' and p.user_id is distinct from p_skip and p.user_id is distinct from (select auth.uid())
        group by p.user_id) u
      group by u.games
    loop
      select * into strict v_first from public.events where id = r.games[1];
      perform private.notify(r.users, v_type, v_first,
        case when v_type = 'event_cancelled' and v_first.starts_at < v_awake + interval '2 hours' then v_now else private.next_awake(v_now + p_wait) end,
        v_first.starts_at, jsonb_build_object('games', cardinality(r.games), 'batch', to_jsonb(v_batch)));
    end loop;
  end loop;
end;
$$;

/* One team's games in one tournament. A game stays the same one while its day does, and when the matches are drawn
   again it moves to another day before a new one is made, so that answers and the price aren't lost. */
create function private.sync_team_games(t private.tournaments, p_entry private.tournament_teams, p_team_id uuid, p_skip uuid, p_wait interval)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_plays boolean := p_entry.team_id is not distinct from p_team_id and p_entry.withdrawn_at is null
    and t.published_at is not null and t.cancelled_at is null and t.stopped_at is null and t.deleted_at is null;
  v_venue uuid;
  v_left public.events[]; -- still to come, on a day the team no longer plays
  v_before public.events[] := '{}';
  v_added uuid[] := '{}';
  v_off uuid[];
  v_on uuid[] := '{}';
  v_untold uuid[];
  v_first uuid;
  v_like public.events;
  e public.events;
  d record;
begin
  perform 1 from public.events where tournament_team_id = p_entry.id and team_id = p_team_id order by id for update;
  v_left := array(
    select x from public.events x
    where x.tournament_team_id = p_entry.id and x.team_id = p_team_id and x.status = 'scheduled' and x.starts_at > v_now
      and not (v_plays and exists (select 1 from private.tournament_days(p_entry.id) w where w.day = x.tournament_day))
    order by x.starts_at);

  if v_plays then
    -- It had started, and then every match went to another day: nothing was played. One that was paid for stays.
    update public.events x set status = 'cancelled'
      where x.tournament_team_id = p_entry.id and x.team_id = p_team_id and x.status = 'scheduled' and x.starts_at <= v_now
        and not exists (select 1 from private.tournament_days(p_entry.id) w where w.day = x.tournament_day)
        and not exists (select 1 from public.expenses where event_id = x.id);

    for d in select * from private.tournament_days(p_entry.id) w order by w.day loop
      select * into e from public.events where tournament_team_id = p_entry.id and team_id = p_team_id and tournament_day = d.day;
      if e.id is null then
        continue when not d.to_play;
        e := v_left[1];
        v_left := v_left[2:];
      elsif e.status = 'scheduled' and e.starts_at <= v_now then
        update public.events set ends_at = d.ends_at where id = e.id and ends_at < d.ends_at;
        continue;
      end if;

      v_venue := coalesce(v_venue, private.tournament_venue(t, p_entry.id, p_team_id));
      if e.id is null then
        -- The captain says how many players and until when once, and the next games start out the same. Not the price: when it's
        -- the entry fee, it's paid only once.
        select * into v_like from public.events where tournament_team_id = p_entry.id and team_id = p_team_id order by starts_at desc limit 1;
        insert into public.events (team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, tournament_team_id, tournament_day)
          values (p_team_id, 'game', d.starts_at, d.ends_at, v_venue, coalesce(v_like.min_players, 5), 0, coalesce(v_like.deadline_hours, 24),
            private.deadline_for(d.starts_at, coalesce(v_like.deadline_hours, 24)), p_entry.id, d.day)
          returning id into v_first;
        v_added := v_added || v_first;
        continue;
      end if;
      if e.status = 'cancelled' then
        v_on := v_on || e.id;
      else
        v_before := v_before || e;
      end if;
      if (e.tournament_day, e.starts_at, e.ends_at, e.venue_id, e.status) is distinct from (d.day, d.starts_at, d.ends_at, v_venue, 'scheduled') then
        update public.events set tournament_day = d.day, starts_at = d.starts_at, ends_at = d.ends_at, venue_id = v_venue, status = 'scheduled',
            rsvp_deadline = private.deadline_for(d.starts_at, deadline_hours, rsvp_deadline)
          where id = e.id returning * into e;
        update public.rsvps set late = false where event_id = e.id and late and answered_at <= e.rsvp_deadline;
      end if;
    end loop;
  end if;

  v_off := array(select x.id from unnest(v_left) x);
  update public.events set status = 'cancelled' where id = any (v_off);

  -- Whoever is about to hear that there are games will hear the right day and time.
  v_untold := array(
    select distinct g.id::uuid from public.notifications n join private.notification_queue q on q.notification_id = n.id join public.events x on x.id = n.event_id
    cross join lateral jsonb_array_elements_text(n.payload -> 'batch') g (id)
    where x.tournament_team_id = p_entry.id and x.team_id = p_team_id and n.type = 'event_created' and q.done_at is null and q.leased_until is null);
  select x.id into v_first from unnest(v_before) b join public.events x on x.id = b.id
    where x.id <> all (v_untold) and (x.starts_at <> b.starts_at or x.venue_id <> b.venue_id) order by x.starts_at limit 1;
  if found then
    perform private.notify_changed(array(select b from unnest(v_before) b where b.id <> all (v_untold)), v_first, p_skip, p_wait);
  end if;
  perform private.tell_tournament_games(p_entry.id, p_team_id, v_added, v_off, v_on, p_skip, p_wait);
end;
$$;

/* Keeps every 5aside team's games the same as the tournament's matches. Called at the end of whatever changes these, and
   doing it again changes nothing. Whoever accepted the invite has alerts of their own from part 2, about each match, so
   they only get these when p_tell_captain says there are none for what happened. */
create function private.sync_tournament_games(p_id uuid, p_tell_captain boolean default false, p_wait interval default '2 minutes')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments;
  r record;
begin
  select * into t from private.tournaments where id = p_id;
  for r in
    select x as entry, g.team_id from private.tournament_teams x
    cross join lateral (
      select x.team_id where x.team_id is not null
      -- Games stay behind in a team that's no longer the one that plays.
      union select e.team_id from public.events e where e.tournament_team_id = x.id) g
    where x.tournament_id = p_id
    order by g.team_id, x.id
  loop
    perform private.sync_team_games(t, r.entry, r.team_id, case when not p_tell_captain then (r.entry).user_id end, p_wait);
  end loop;
  if found then
    perform private.wake_sender();
  end if;
end;
$$;

-- ---------- which 5aside team it is ----------

/* Whoever accepted the invite says which of their teams it is: one where they're captain or admin. Without a team, it
   takes the games out again, and then the captain and the admin of that team can do it too. */
create function private.link_tournament_team(p_entry_id uuid, p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  t private.tournaments;
  v_entry private.tournament_teams;
begin
  select * into t from private.tournaments where id = (select tournament_id from private.tournament_teams where id = p_entry_id) and deleted_at is null for update;
  select * into v_entry from private.tournament_teams where id = p_entry_id;
  if t.id is null or v_entry.id is null
    or not (v_entry.user_id is not distinct from v_user or (p_team_id is null and private.is_staff(v_entry.team_id, v_user))) then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  if v_entry.team_id is not distinct from p_team_id then
    return;
  end if;
  if p_team_id is not null then
    perform private.lock_team_as_staff(p_team_id);
    if v_entry.withdrawn_at is not null or private.tournament_state(t) not in ('draft', 'asked', 'live') then
      raise exception 'tournament_closed' using errcode = 'P0001';
    end if;
    if exists (select 1 from private.tournament_teams where tournament_id = t.id and team_id = p_team_id) then
      raise exception 'tournament_team_linked' using errcode = 'P0001';
    end if;
  end if;
  update private.tournament_teams set team_id = p_team_id where id = p_entry_id;
  perform private.sync_tournament_games(t.id, true);
end;
$$;

/* The tournament behind a team's games: the matches of each day, with our score first. Whether the entry is paid is only
   for the captain and the admin. */
create function private.tournament_games(p_team_id uuid, p_event_id uuid)
returns table (event_id uuid, tournament jsonb)
language sql stable security definer set search_path = ''
as $$
  select e.id, jsonb_build_object('name', t.name, 'code', case when t.published_at is not null and t.stopped_at is null then t.code end, 'format', t.format, 'team', x.name,
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'stage', m.stage, 'round', m.round, 'group', m.group_no, 'starts_at', m.starts_at, 'pitch', m.pitch,
            'opponent', o.name, 'from', case when h.home then m.away_from else m.home_from end,
            'us', case when h.home then m.home_goals else m.away_goals end, 'them', case when h.home then m.away_goals else m.home_goals end,
            'us_pens', case when h.home then m.home_pens else m.away_pens end, 'them_pens', case when h.home then m.away_pens else m.home_pens end,
            'no_show', case when m.no_show is not null then case when (m.no_show = 'home') = h.home then 'us' else 'them' end end) order by m.starts_at, m.number), '[]')
        from private.tournament_matches m
        cross join lateral (select m.home_id = x.id as home) h
        left join private.tournament_teams o on o.id = case when h.home then m.away_id else m.home_id end
        where x.id in (m.home_id, m.away_id) and private.lisbon_day(m.starts_at) = e.tournament_day and e.status = 'scheduled'))
    || case when x.team_id = e.team_id and private.is_staff(e.team_id, (select auth.uid()))
      then jsonb_build_object('entry', jsonb_build_object('id', x.id, 'cents', t.entry_cents, 'paid', x.paid_at is not null)) else '{}' end
  from public.events e
  left join private.tournament_teams x on x.id = e.tournament_team_id
  left join private.tournaments t on t.id = x.tournament_id
  where e.tournament_day is not null
    and exists (select 1 from public.team_members y where y.team_id = e.team_id and y.user_id = (select auth.uid()))
    and case when p_event_id is null then e.team_id = p_team_id and e.ends_at > now() else e.id = p_event_id end;
$$;

-- ---------- who has paid the organiser ----------

/* Only a note, for the organiser and for the team it's about. It doesn't count as a change to the tournament: nobody else
   can see it, so an open page has nothing new to get. */
create function private.set_tournament_entry(p_id uuid, p_cents integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update private.tournaments set entry_cents = nullif(p_cents, 0) where id = p_id and deleted_at is null and organiser_id = private.require_user();
  if not found then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
end;
$$;

create function private.mark_tournament_paid(p_team_id uuid, p_paid boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update private.tournament_teams x set paid_at = case when p_paid then coalesce(x.paid_at, private.clock()) end
    from private.tournaments t where x.id = p_team_id and t.id = x.tournament_id and t.deleted_at is null and t.organiser_id = private.require_user();
  if not found then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------- what was there before, now with this part ----------

/* A tournament's game comes and moves with the tournament, even in a team that's paused: the organiser can't wait for its plan. What the
   captain and the admin do in it stays closed. */
create or replace function private.refuse_when_paused()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_paused boolean;
begin
  if tg_table_name = 'events' then
    if new.tournament_day is not null and (tg_op = 'INSERT' or (new.min_players, new.cost_cents, new.reminded_at) is not distinct from (old.min_players, old.cost_cents, old.reminded_at)) then
      return new;
    end if;
  end if;
  if tg_table_name in ('polls', 'event_series') or (tg_table_name = 'events' and tg_op = 'INSERT') then
    v_paused := (private.plan_of(new.team_id)).paused;
  elsif tg_table_name = 'events' then
    v_paused := new.status <> 'cancelled' and private.event_paused(new.team_id, new.starts_at);
  elsif new.event_id is not null then
    v_paused := (select private.event_paused(e.team_id, e.starts_at) from public.events e where e.id = new.event_id);
  end if;
  if v_paused then
    raise exception 'team_paused' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

/* With the tournament's name, and who it's against when that day has only one match. */
create or replace function private.event_payload(p_event public.events)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('team', t.name, 'kind', p_event.kind, 'starts_at', p_event.starts_at, 'deadline', p_event.rsvp_deadline,
    'venue', v.name, 'going', private.players_going(p_event.id), 'min', p_event.min_players)
    || case when p_event.match_id is null then '{}'::jsonb else jsonb_build_object('opponent', private.opponent_name(p_event)) end
    || case when p_event.tournament_team_id is null then '{}'::jsonb else (
      select jsonb_build_object('tournament', r.name, 'matches', count(m.id), 'opponent', case when count(m.id) = 1 then min(o.name) end)
      from private.tournament_teams x
      join private.tournaments r on r.id = x.tournament_id
      left join private.tournament_matches m on x.id in (m.home_id, m.away_id) and not m.auto and private.lisbon_day(m.starts_at) = p_event.tournament_day
      left join private.tournament_teams o on o.id in (m.home_id, m.away_id) and o.id <> x.id
      where x.id = p_event.tournament_team_id
      group by r.id) end
  from public.teams t, public.venues v
  where t.id = p_event.team_id and v.id = p_event.venue_id;
$$;

-- Two more things to say: who already hears it some other way, and how long to wait for more changes. The old one goes, or a
-- call with two arguments could mean either.
drop function private.notify_changed(public.events[], uuid);
create function private.notify_changed(p_before public.events[], p_chosen uuid, p_skip uuid default null, p_wait interval default '0')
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
          where p.user_id <> v_user and p.user_id is distinct from p_skip
            and not exists (select 1 from public.notifications n where n.id = any (v_waiting) and n.type <> 'player_invited' and n.user_id = p.user_id)
            and (v_event.starts_at <> v_was.starts_at or p.status is distinct from 'not_going')),
        'event_changed', v_event, private.next_awake(private.clock() + p_wait), v_event.starts_at,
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

/* In a tournament's game, the day, the time and the pitch are the organiser's. */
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
  if ((private.other_event(v_event)).id is not null or v_event.tournament_day is not null) and (private.lisbon_time(p_date, p_time) is distinct from v_event.starts_at
      or v_event.starts_at + make_interval(mins => p_duration_minutes) is distinct from v_event.ends_at
      or (select private.is_other_venue(v, p_venue, p_address) from public.venues v where v.id = v_event.venue_id)) then
    raise exception '%', case when v_event.tournament_day is null then 'match_linked' else 'tournament_game' end using errcode = 'P0001';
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

/* Nor can the team cancel it, or bring it back. */
create or replace function private.set_event_cancelled(p_event_id uuid, p_cancelled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_other public.events := private.other_event(v_event);
begin
  if v_event.tournament_day is not null then
    raise exception 'tournament_game' using errcode = 'P0001';
  end if;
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

/* With the tournaments it plays in: they count for the record and for how many matches each one played. Who scored stays in the
   tournament, where names are just what someone wrote. */
create or replace function private.team_results(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_member(p_team_id, private.require_user());
  return (
    with played as materialized (
      select e.id, null::uuid as match_id, e.starts_at, e.ends_at, private.opponent_name(e) as opponent, null::text as tournament, null::integer as us_pens, null::integer as them_pens, null::text as no_show,
        r.state, r.us, r.them, r.mine, r.lineup_saved
      from public.events e cross join lateral private.match_result(e) r
      where e.team_id = p_team_id and e.match_id is not null and e.status = 'scheduled' and e.starts_at <= private.clock()
        and (r.state is not null or (e.ends_at <= private.clock() and private.opponent_name(e) is not null))
      union all
      -- A tournament's matches with a result: it's the organiser's, so there's nothing for the team to write or confirm.
      select e.id, m.id, m.starts_at, m.starts_at + make_interval(mins => t.match_minutes), o.name, t.name, case when h.home then m.home_pens else m.away_pens end, case when h.home then m.away_pens else m.home_pens end,
        case when m.no_show is not null then case when (m.no_show = 'home') = h.home then 'us' else 'them' end end,
        'final', case when h.home then m.home_goals else m.away_goals end, case when h.home then m.away_goals else m.home_goals end, true, false
      from public.events e
      join private.tournament_teams x on x.id = e.tournament_team_id
      join private.tournaments t on t.id = x.tournament_id
      join private.tournament_matches m on x.id in (m.home_id, m.away_id) and m.home_goals is not null and not m.auto and private.lisbon_day(m.starts_at) = e.tournament_day
      cross join lateral (select m.home_id = x.id as home) h
      join private.tournament_teams o on o.id = case when h.home then m.away_id else m.home_id end
      where e.team_id = p_team_id and e.status = 'scheduled'
    ), numbers as (
      select n.user_id, count(*) as matches, sum(n.goals) as goals
      from (
        select l.user_id, l.goals from played p join private.match_players l on l.event_id = p.id where p.lineup_saved and l.user_id is not null
        union all
        select v.user_id, 0 from played p join public.rsvps v on v.event_id = p.id and v.status = 'going' where p.state = 'final' and not p.lineup_saved and p.no_show is null
      ) n group by n.user_id
    )
    select jsonb_build_object(
      'record', (select jsonb_build_object('won', count(*) filter (where us > them), 'drawn', count(*) filter (where us = them), 'lost', count(*) filter (where us < them),
          'scored', coalesce(sum(us), 0), 'conceded', coalesce(sum(them), 0)) from played where state = 'final'),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('event_id', id, 'opponent', opponent, 'starts_at', starts_at, 'ends_at', ends_at,
          'state', state, 'us', us, 'them', them, 'mine', mine, 'lineup', lineup_saved,
          'match_id', match_id, 'tournament', tournament, 'us_pens', us_pens, 'them_pens', them_pens, 'no_show', no_show) order by starts_at desc), '[]')
        from (select * from played order by starts_at desc limit 100) latest),
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', n.user_id, 'name', p.display_name, 'matches', n.matches, 'goals', n.goals)
          order by n.goals desc, n.matches desc, p.display_name), '[]')
        from numbers n
        join public.team_members m on m.team_id = p_team_id and m.user_id = n.user_id
        join public.profiles p on p.id = n.user_id)));
end;
$$;

create or replace function private.advance_tournament(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_known jsonb;
  m private.tournament_matches;
  v_home uuid;
  v_away uuid;
  v_out text;
  v_home_won boolean;
begin
  update private.tournament_matches set home_goals = null, away_goals = null, no_show = null, auto = false where tournament_id = p_id and auto;
  -- If both left, it's lost by whoever left first.
  update private.tournament_matches x set auto = true, no_show = o.out, home_goals = case o.out when 'home' then 0 else 3 end, away_goals = case o.out when 'home' then 3 else 0 end
    from private.tournament_matches y
    join private.tournament_teams h on h.id = y.home_id
    join private.tournament_teams a on a.id = y.away_id
    cross join lateral (select case when a.withdrawn_at is null or h.withdrawn_at <= a.withdrawn_at then 'home' else 'away' end as out) o
    where x.id = y.id and y.tournament_id = p_id and y.stage = 'table' and y.home_goals is null and (h.withdrawn_at is not null or a.withdrawn_at is not null);

  select coalesce(jsonb_object_agg(r.place || chr(64 + r.group_no), r.team_id), '{}') into v_known
    from private.tournament_table(p_id) r where not r.level and private.group_over(p_id, r.group_no);

  for m in select * from private.tournament_matches where tournament_id = p_id and stage <> 'table' order by number loop
    v_home := case when m.home_from is null then m.home_id else (v_known ->> m.home_from)::uuid end;
    v_away := case when m.away_from is null then m.away_id else (v_known ->> m.away_from)::uuid end;
    if v_home is distinct from m.home_id or v_away is distinct from m.away_id then
      if m.home_goals is not null then
        raise exception 'next_match_played' using errcode = 'P0001';
      end if;
      update private.tournament_matches set home_id = v_home, away_id = v_away, version = version + 1 where id = m.id;
    end if;
    if m.home_goals is null and v_home is not null and v_away is not null then
      select case when h.withdrawn_at is null and a.withdrawn_at is null then null
          when a.withdrawn_at is null or h.withdrawn_at <= a.withdrawn_at then 'home' else 'away' end into v_out
        from private.tournament_teams h, private.tournament_teams a where h.id = v_home and a.id = v_away;
      if v_out is not null then
        update private.tournament_matches set auto = true, no_show = v_out, home_goals = case v_out when 'home' then 0 else 3 end, away_goals = case v_out when 'home' then 3 else 0 end
          where id = m.id returning * into m;
      end if;
    end if;
    if m.home_goals is not null then
      v_home_won := m.home_goals > m.away_goals or (m.home_goals = m.away_goals and m.home_pens > m.away_pens);
      v_known := v_known || jsonb_build_object('W' || m.number, case when v_home_won then v_home else v_away end, 'L' || m.number, case when v_home_won then v_away else v_home end);
    end if;
  end loop;

  update private.tournaments t set finished_at = case when x.over then coalesce(t.finished_at, private.clock()) end
    from (select not exists (select 1 from private.tournament_matches where tournament_id = p_id and home_goals is null)
      and exists (select 1 from private.tournament_podium(p_id) where place = 1) as over) x
    where t.id = p_id;
  perform private.sync_tournament_games(p_id);
end;
$$;

create or replace function private.build_tournament(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments;
  v_teams integer;
  v_step integer;
begin
  select * into t from private.tournaments where id = p_id;
  select count(*) into v_teams from private.tournament_teams where tournament_id = p_id;
  delete from private.tournament_matches where tournament_id = p_id;
  if not private.tournament_fits(t.format, v_teams, t.group_count, t.through_count) then
    update private.tournaments set drawn_at = null where id = p_id;
    update private.tournament_teams set group_no = null where tournament_id = p_id;
    perform private.sync_tournament_games(p_id, p_wait => '10 minutes');
    return;
  end if;

  v_step := t.match_minutes + t.gap_minutes;
  if t.weekly and exists (
    select 1 from private.tournament_times(t.format, v_teams, t.legs, t.group_count, t.through_count, t.third_place, true, t.pitches, 1) s
    where extract(epoch from t.first_time) / 60 + s.turn * v_step >= 1440) then
    raise exception 'round_too_long' using errcode = 'P0001';
  end if;

  update private.tournament_teams set tie_rank = null, tie_with = null,
      group_no = case t.format when 'league' then 1 when 'groups' then (seat - 1) % t.group_count + 1 end
    where tournament_id = p_id;
  insert into private.tournament_matches (tournament_id, number, stage, round, group_no, home_id, away_id, home_from, away_from, starts_at, pitch)
    select p_id, f.number, f.stage, f.round, f.group_no, h.id, a.id, f.home_from, f.away_from,
      -- Day by day and hour by hour, so that matches stay at the same time when the clocks change.
      private.lisbon_time(t.starts_on + s.day * (case when t.weekly then 7 else 1 end), t.first_time + make_interval(mins => s.turn * v_step)), s.pitch
    from private.tournament_fixtures(t.format, v_teams, t.legs, t.group_count, t.through_count, t.third_place) f
    join private.tournament_times(t.format, v_teams, t.legs, t.group_count, t.through_count, t.third_place, t.weekly, t.pitches,
      1 + (extract(epoch from t.last_time - t.first_time) / 60)::integer / v_step) s on s.number = f.number
    left join private.tournament_teams h on h.tournament_id = p_id and h.seat = f.home_seat
    left join private.tournament_teams a on a.tournament_id = p_id and a.seat = f.away_seat;
  if (select max(starts_at) from private.tournament_matches where tournament_id = p_id)
    >= coalesce(t.ends_at, private.lisbon_time((t.starts_on + interval '6 months')::date + 1, '00:00')) then
    raise exception 'tournament_too_long' using errcode = 'P0001';
  end if;
  update private.tournaments set drawn_at = coalesce(drawn_at, private.clock()) where id = p_id;
  -- The organiser may still be trying other draws.
  perform private.sync_tournament_games(p_id, p_wait => '10 minutes');
end;
$$;

create or replace function private.swap_tournament_teams(p_id uuid, p_first uuid, p_second uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_to_draw(p_id);
begin
  if t.drawn_at is null or (select count(*) from private.tournament_teams where tournament_id = p_id and id in (p_first, p_second)) <> 2 then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  update private.tournament_teams x set seat = y.seat, group_no = y.group_no from private.tournament_teams y
    where x.id in (p_first, p_second) and y.id in (p_first, p_second) and y.id <> x.id;
  update private.tournament_matches set
      home_id = case home_id when p_first then p_second when p_second then p_first else home_id end,
      away_id = case away_id when p_first then p_second when p_second then p_first else away_id end
    where tournament_id = p_id and (home_id in (p_first, p_second) or away_id in (p_first, p_second));
  perform private.notify_tournament_matches(p_id);
  perform private.sync_tournament_games(p_id, p_wait => '10 minutes');
end;
$$;

create or replace function private.move_tournament_match(p_match_id uuid, p_date date, p_time time, p_pitch integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament((select tournament_id from private.tournament_matches where id = p_match_id));
  v_at timestamptz := private.lisbon_time(p_date, p_time);
  m private.tournament_matches;
begin
  -- The matches may have been made again while this waited for its turn.
  select * into m from private.tournament_matches where id = p_match_id;
  if m.id is null then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  if v_at is null or p_date < t.starts_on then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  if v_at >= coalesce(t.ends_at, private.lisbon_time((t.starts_on + interval '6 months')::date + 1, '00:00')) then
    raise exception 'tournament_too_long' using errcode = 'P0001';
  end if;
  update private.tournament_matches set starts_at = v_at, pitch = p_pitch where id = p_match_id;
  if m.home_goals is null then
    perform private.notify_tournament_moved(p_match_id, m.starts_at, m.pitch);
  end if;
  perform private.sync_tournament_games(t.id);
end;
$$;

create or replace function private.update_tournament(p_id uuid, p_name text, p_venue text, p_address text, p_starts_on date)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
begin
  if p_starts_on is distinct from t.starts_on then
    t := private.lock_tournament_to_draw(p_id);
    if p_starts_on is null or p_starts_on not between private.lisbon_today() and private.lisbon_today() + 366 then
      raise exception 'bad_date' using errcode = 'P0001';
    end if;
  end if;
  update private.tournaments set name = btrim(p_name), venue = btrim(p_venue), address = coalesce(btrim(p_address), ''), starts_on = p_starts_on where id = p_id;
  if p_starts_on is distinct from t.starts_on and t.drawn_at is not null then
    perform private.build_tournament(p_id);
  elsif (btrim(p_venue), coalesce(btrim(p_address), '')) is distinct from (t.venue, t.address) then
    perform private.sync_tournament_games(p_id, true);
  end if;
end;
$$;

create or replace function private.cancel_tournament(p_id uuid, p_cancelled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments;
begin
  select * into t from private.tournaments where id = p_id and deleted_at is null for update;
  if t.id is null or t.organiser_id is distinct from private.require_user() then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  if t.published_at is null then
    raise exception 'tournament_not_published' using errcode = 'P0001';
  end if;
  if t.stopped_at is not null or t.ends_at <= private.clock() then
    raise exception 'tournament_closed' using errcode = 'P0001';
  end if;
  if (t.cancelled_at is not null) = p_cancelled then
    return;
  end if;
  update private.tournaments set cancelled_at = case when p_cancelled then private.clock() end, revision = revision + 1 where id = p_id;
  if p_cancelled then
    update private.tournament_requests set closed_at = private.clock(), outcome = 'withdrawn' where tournament_id = p_id and closed_at is null;
  end if;
  perform private.notify_tournament_cancelled(p_id);
  perform private.sync_tournament_games(p_id, p_wait => '0');
end;
$$;

create or replace function private.stop_tournament(p_tournament_id uuid, p_stopped boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  t private.tournaments;
begin
  select * into t from private.tournaments where id = p_tournament_id for update;
  if t.id is null or t.published_at is null then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  if (t.stopped_at is not null) = p_stopped then
    return;
  end if;
  update private.tournaments set stopped_at = case when p_stopped then private.clock() end, revision = revision + 1 where id = t.id;
  perform private.write_tournament_log(gen_random_uuid(), v_manager, case when p_stopped then 'tournament_stopped' else 'tournament_resumed' end, t.id, null, null, p_note);
  perform private.sync_tournament_games(t.id, true, '0');
end;
$$;

create or replace function private.activate_tournament(p_id uuid, p_tournament_id uuid, p_teams integer, p_cents integer, p_note text, p_request_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_now timestamptz := private.clock();
  v_places integer := greatest(10, p_teams + p_teams % 2);
  v_ends timestamptz := private.six_months_from(v_now);
  v_new boolean;
  t private.tournaments;
  v_request private.tournament_requests;
begin
  select * into t from private.tournaments where id = p_tournament_id and deleted_at is null for update;
  if t.id is null then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.manager_log where id = p_id) then
    return 'already';
  end if;
  v_new := t.published_at is null or t.stopped_at is not null;
  if t.cancelled_at is not null or (not v_new and t.ends_at <= v_now) then
    raise exception 'tournament_closed' using errcode = 'P0001';
  end if;
  select * into v_request from private.tournament_requests where tournament_id = t.id and closed_at is null for update;
  if p_request_id is not null and p_request_id is distinct from v_request.id then
    raise exception 'request_closed' using errcode = 'P0001';
  end if;
  if p_teams is null or v_places > 32 or v_places < (select count(*) from private.tournament_teams where tournament_id = t.id)
    or (t.places is not null and (v_places < t.places or (v_places = t.places and not v_new))) then
    raise exception 'bad_tournament_size' using errcode = '23514';
  end if;
  if p_cents is null or p_cents not between 0 and 100000 then
    raise exception 'bad_plan' using errcode = '23514';
  end if;
  if v_new then
    perform private.check_tournament_ends(t.id, v_ends);
  elsif exists (select 1 from private.tournament_matches where tournament_id = t.id and home_goals is not null) then
    raise exception 'tournament_started' using errcode = 'P0001';
  end if;

  update private.tournaments set places = v_places, published_at = coalesce(published_at, v_now), ends_at = case when v_new then v_ends else ends_at end,
      stopped_at = null, revision = revision + 1
    where id = t.id returning * into t;
  insert into private.tournament_payments (id, tournament_id, payer_id, payer_name, places, amount_cents, consent_at, paid_at)
    values (p_id, t.id, t.organiser_id, coalesce((select display_name from public.profiles where id = t.organiser_id), t.organiser_name), v_places, p_cents, v_request.consent_at, v_now);
  update private.tournament_requests set closed_at = v_now, outcome = 'activated' where id = v_request.id;
  perform private.write_tournament_log(p_id, v_manager, case when v_new then 'tournament_activated' else 'tournament_more' end, t.id, v_places, p_cents, p_note);

  perform private.sync_tournament_games(t.id, p_wait => '10 minutes');
  if t.organiser_id is not null then
    with added as (
      insert into public.notifications (user_id, type, payload, created_at)
        values (t.organiser_id, 'tournament_published', jsonb_build_object('tournament', t.name, 'tournament_id', t.id, 'places', v_places, 'more', not v_new,
          'last_day', private.lisbon_day(t.ends_at) - 1, 'starts_at', v_now), v_now)
        returning id
    )
    insert into private.notification_queue (notification_id, send_after, expires_at)
      select id, private.next_awake(v_now), private.next_awake(v_now) + interval '3 days' from added;
    perform private.wake_sender();
  end if;
  return 'done';
end;
$$;

create or replace function private.renew_tournament_invite(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id);
begin
  update private.tournament_teams set code = private.new_tournament_code(), accepted_at = null, accepted_by = null, user_id = null, team_id = null where id = p_team_id;
  perform private.sync_tournament_games(t.id, true);
end;
$$;

/* The team's games go before it does: after that, nothing says which ones they were. */
create or replace function private.remove_tournament_team(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id, true);
begin
  update private.tournament_teams set team_id = null where id = p_team_id;
  perform private.sync_tournament_games(t.id, true);
  delete from private.tournament_teams where id = p_team_id;
  update private.tournament_teams x set seat = o.seat
    from (select id, row_number() over (order by seat) as seat from private.tournament_teams where tournament_id = t.id) o where x.id = o.id and x.seat <> o.seat;
  if t.drawn_at is not null then
    perform private.build_tournament(t.id);
  end if;
end;
$$;

/* Only the organiser's has who paid. A helper's doesn't, nor does the public page. */
create or replace function private.my_tournament(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  t private.tournaments;
  v_mine boolean;
  v_facts jsonb;
begin
  select * into t from private.tournaments where id = p_id and deleted_at is null;
  v_mine := t.organiser_id is not distinct from private.require_user();
  if t.id is null or not (v_mine or (t.published_at is not null and private.helps_tournament(p_id))) then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  v_facts := private.tournament_facts(p_id) || jsonb_build_object('id', t.id, 'role', case when v_mine then 'organiser' else 'helper' end,
    'legs', t.legs, 'third_place', t.third_place, 'first_time', to_char(t.first_time, 'HH24:MI'), 'last_time', to_char(t.last_time, 'HH24:MI'),
    'weekly', t.weekly, 'pitches', t.pitches, 'match_minutes', t.match_minutes, 'gap_minutes', t.gap_minutes, 'drawn', t.drawn_at is not null,
    'scorers', private.tournament_scorer_list(p_id), 'scorers_public', t.scorers_public);
  if not v_mine then
    return v_facts || jsonb_build_object('places', (select count(*) from private.tournament_teams where tournament_id = p_id), 'request', null, 'invites', '{}'::jsonb,
      'helpers', '[]'::jsonb, 'written', '{}'::jsonb, 'level', '[]'::jsonb);
  end if;
  return v_facts || jsonb_build_object(
    'entry_cents', t.entry_cents, 'paid', (select coalesce(jsonb_object_agg(x.id, x.paid_at), '{}') from private.tournament_teams x where x.tournament_id = p_id and x.paid_at is not null),
    'places', private.tournament_places(t), 'request', private.open_tournament_request(t.id),
    'invites', (select coalesce(jsonb_object_agg(x.id, jsonb_build_object('code', x.code, 'accepted_by', x.accepted_by, 'confirmed', x.confirmed)), '{}')
      from private.tournament_teams x where x.tournament_id = p_id),
    -- A link that was used is no use to anyone else, so it isn't shown again.
    'helpers', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'code', case when h.user_id is null then h.code end, 'account', p.display_name) order by h.created_at, h.id), '[]')
      from private.tournament_helpers h left join public.profiles p on p.id = h.user_id where h.tournament_id = p_id),
    -- Who wrote each result, when it wasn't the organiser.
    'written', (select coalesce(jsonb_object_agg(m.id, p.display_name), '{}') from private.tournament_matches m join public.profiles p on p.id = m.written_by
      where m.tournament_id = p_id and m.written_by is distinct from t.organiser_id),
    -- Teams that nothing separates, where it matters: who goes through, or the first places of a league.
    'level', (select coalesce(jsonb_agg(to_jsonb(g.level_with) order by g.group_no, g.place), '[]') from (
      select distinct r.group_no, r.place, r.level_with from private.tournament_table(p_id) r
      where r.level and t.format <> 'knockout' and private.group_over(p_id, r.group_no)
        and r.place <= case t.format when 'groups' then t.through_count else greatest(3, cardinality(t.prizes)) end) g));
end;
$$;

/* 'entries': the teams I accepted the invite for, which 5aside team each one is, and whether it has paid. */
create or replace function private.my_tournaments()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x.item order by x.done, x.starts_on, x.created_at), '[]') from (
    select jsonb_build_object('id', t.id, 'code', case when t.published_at is not null and t.stopped_at is null then t.code end, 'name', t.name, 'venue', t.venue, 'starts_on', t.starts_on,
        'state', s.state, 'mine', t.organiser_id is not distinct from private.require_user(), 'helper', private.helps_tournament(t.id),
        'teams', (select count(*) from private.tournament_teams where tournament_id = t.id),
        'team', (select name from private.tournament_teams where tournament_id = t.id and user_id = private.require_user() order by accepted_at limit 1),
        'entries', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'left', e.withdrawn_at is not null, 'cents', t.entry_cents, 'paid', e.paid_at is not null,
            'team', case when g.id is not null then jsonb_build_object('id', g.id, 'name', g.name) end) order by e.accepted_at), '[]')
          from private.tournament_teams e left join public.teams g on g.id = e.team_id where e.tournament_id = t.id and e.user_id = private.require_user())) as item,
      s.state in ('finished', 'ended', 'cancelled', 'stopped') as done, t.starts_on, t.created_at
    from private.tournaments t cross join lateral (select private.tournament_state(t) as state) s
    where t.deleted_at is null and t.id in (
      select id from private.tournaments where organiser_id = private.require_user()
      union all select tournament_id from private.tournament_helpers where user_id = private.require_user()
      union all select tournament_id from private.tournament_teams where user_id = private.require_user())) x;
$$;

/* With what it costs to enter, but not who has paid. */
create or replace function private.tournament_invite(p_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('tournament', t.name, 'venue', t.venue, 'address', t.address, 'starts_on', t.starts_on, 'organiser', t.organiser_name, 'team', x.name, 'entry_cents', t.entry_cents,
    'accepted', x.accepted_at is not null, 'state', case when x.withdrawn_at is not null then 'left' else private.tournament_state(t) end,
    'code', case when t.published_at is not null and t.stopped_at is null then t.code end)
  from private.tournament_teams x join private.tournaments t on t.id = x.tournament_id
  where x.code = upper(btrim(p_code)) and t.deleted_at is null;
$$;

-- ---------- what the app can call ----------

create function public.link_tournament_team(p_entry_id uuid, p_team_id uuid default null) returns void
  language sql set search_path = '' as $$ select private.link_tournament_team(p_entry_id, p_team_id) $$;
create function public.tournament_games(p_team_id uuid default null, p_event_id uuid default null) returns table (event_id uuid, tournament jsonb)
  language sql stable set search_path = '' as $$ select * from private.tournament_games(p_team_id, p_event_id) $$;
create function public.set_tournament_entry(p_id uuid, p_cents integer) returns void
  language sql set search_path = '' as $$ select private.set_tournament_entry(p_id, p_cents) $$;
create function public.mark_tournament_paid(p_team_id uuid, p_paid boolean) returns void
  language sql set search_path = '' as $$ select private.mark_tournament_paid(p_team_id, p_paid) $$;

-- ---------- grants ----------

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;

-- The only three things a logged-out visitor can do in this database, as before: EVERY LATER MIGRATION that repeats the two
-- revokes above has to repeat this grant too, or the tournaments' public pages stop working.
grant usage on schema private to anon;
grant execute on function
  private.tournament_page(text, integer), private.tournament_invite(text), private.accept_tournament_invite(text, text),
  public.tournament_page(text, integer), public.tournament_invite(text), public.accept_tournament_invite(text, text)
  to anon, authenticated;

grant execute on function
  private.link_tournament_team(uuid, uuid),
  private.tournament_games(uuid, uuid),
  private.set_tournament_entry(uuid, integer),
  private.mark_tournament_paid(uuid, boolean),
  public.link_tournament_team(uuid, uuid),
  public.tournament_games(uuid, uuid),
  public.set_tournament_entry(uuid, integer),
  public.mark_tournament_paid(uuid, boolean)
  to authenticated;
