-- M16 — A tournament's matches while they're being played: starting one, its two parts and the break. See docs/TOURNAMENTS.md.
--
-- Being played never counts as a result: goals stay empty until someone writes it, and the tables, who goes through and the
-- alerts only look at goals. Nothing runs by itself either: the referee taps each step, and the app works out the clock.

-- ---------- tables ----------

/* match_minutes is the time played, without the break: 30 minutes in 2 parts are 15 + 15. */
alter table private.tournaments
  add column parts smallint not null default 1 check (parts in (1, 2)),
  add column break_minutes smallint not null default 0 check (break_minutes between 0 and 30),
  add constraint tournaments_break_check check (parts = 2 or break_minutes = 0);
-- The ones there are keep their times. New ones start with this, and the organiser changes it before the draw.
alter table private.tournaments alter column parts set default 2, alter column break_minutes set default 5;

/* When each step was tapped. A match with a result isn't being played, so it has none of them. */
alter table private.tournament_matches
  add column started_at timestamptz,
  add column break_at timestamptz,
  add column second_at timestamptz,
  add constraint tournament_matches_playing_check check (
    (started_at is null or (home_goals is null and home_id is not null and away_id is not null))
    and (break_at is null or started_at is not null) and (second_at is null or break_at is not null));

-- ---------- playing ----------

create function private.match_step(m private.tournament_matches)
returns text
language sql immutable set search_path = ''
as $$
  select case when m.home_goals is not null then 'over' when m.second_at is not null then 'second' when m.break_at is not null then 'break'
    when m.started_at is not null then 'first' else 'waiting' end;
$$;

/* One step forward, or one back to undo a tap by mistake: waiting, first, break, second. Writing the result is what ends it.
   p_from is what was on the screen. If two people tap the same thing, the second one changes nothing. */
create function private.run_tournament_match(p_match_id uuid, p_version integer, p_from text, p_to text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m private.tournament_matches := private.lock_tournament_match(p_match_id, p_version);
  t private.tournaments;
  v_steps constant text[] := array['waiting', 'first', 'break', 'second'];
begin
  select * into t from private.tournaments where id = m.tournament_id;
  if private.match_step(m) = p_to then
    return;
  end if;
  if private.match_step(m) is distinct from p_from or (abs(array_position(v_steps, p_to) - array_position(v_steps, p_from)) = 1) is distinct from true
    or (p_to = 'break' and t.parts = 1) then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  if p_from = 'waiting' and private.lisbon_today() < t.starts_on then
    raise exception 'tournament_not_begun' using errcode = 'P0001';
  end if;
  update private.tournament_matches set
      started_at = case p_to when 'waiting' then null when 'first' then coalesce(started_at, private.clock()) else started_at end,
      break_at = case p_to when 'break' then coalesce(break_at, private.clock()) when 'second' then break_at end,
      second_at = case p_to when 'second' then private.clock() end
    where id = m.id;
  if p_from = 'waiting' then
    -- It's being played, so nobody needs its new time.
    perform private.take_back_tournament_alerts('tournament_moved', t.id, m.id);
  end if;
end;
$$;

-- ---------- what changes because a match may be under way ----------

/* The same, for a change that's only possible until the first match starts or has a result. */
create or replace function private.lock_tournament_to_draw(p_id uuid)
returns private.tournaments
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
begin
  if exists (select 1 from private.tournament_matches where tournament_id = p_id and (home_goals is not null or started_at is not null)) then
    raise exception 'tournament_started' using errcode = 'P0001';
  end if;
  return t;
end;
$$;

/* Asks the Gestores to publish it or, once it's published, for more teams. p_teams is how many it's for. */
create or replace function private.request_tournament(p_id uuid, p_teams integer, p_consent boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
  v_now timestamptz := private.clock();
  v_places integer := greatest(10, p_teams + p_teams % 2);
  v_cents integer;
  v_request private.tournament_requests;
begin
  if p_consent is distinct from true then
    raise exception 'no_consent' using errcode = 'P0001';
  end if;
  if (select count(*) from private.tournament_teams where tournament_id = p_id) < 2 then
    raise exception 'too_few_teams' using errcode = 'P0001';
  end if;
  if v_places is null or v_places > 32 or v_places <= t.places or v_places < (select count(*) from private.tournament_teams where tournament_id = p_id) then
    raise exception 'bad_tournament_size' using errcode = '23514';
  end if;
  if t.published_at is null then
    perform private.check_tournament_ends(p_id, private.six_months_from(v_now));
  elsif exists (select 1 from private.tournament_matches where tournament_id = p_id and (home_goals is not null or started_at is not null)) then
    -- No team can come in any more, so nobody pays for more places.
    raise exception 'tournament_started' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.tournament_requests where tournament_id = p_id and closed_at is null and places = v_places) then
    return;
  end if;
  if (select count(*) from private.tournament_requests where tournament_id = p_id and created_at > v_now - interval '24 hours') >= 5 then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;
  v_cents := private.tournament_cents(v_places) - case when t.published_at is null then 0 else private.tournament_cents(t.places) end;
  update private.tournament_requests set closed_at = v_now, outcome = 'replaced' where tournament_id = p_id and closed_at is null;
  insert into private.tournament_requests (tournament_id, user_id, places, cents, consent_at, created_at)
    values (p_id, t.organiser_id, v_places, v_cents, v_now, v_now) returning * into v_request;

  with added as (
    insert into public.notifications (user_id, type, payload, created_at)
      select m.user_id, 'tournament_requested',
        -- starts_at is for an app that hasn't updated: it skips alerts it doesn't know, but only if they have one.
        jsonb_build_object('tournament', t.name, 'tournament_id', t.id, 'request', v_request.id, 'places', v_places, 'cents', v_cents, 'more', t.published_at is not null,
          'by', p.display_name, 'starts_at', v_now), v_now
      from private.managers m cross join public.profiles p where p.id = t.organiser_id
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, private.next_awake(v_now), private.next_awake(v_now) + interval '3 days' from added;
  perform private.wake_sender();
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
  elsif exists (select 1 from private.tournament_matches where tournament_id = t.id and (home_goals is not null or started_at is not null)) then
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
  if m.started_at is not null then
    raise exception 'match_playing' using errcode = 'P0001';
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
  update private.tournament_matches x set auto = true, no_show = o.out, home_goals = case o.out when 'home' then 0 else 3 end, away_goals = case o.out when 'home' then 3 else 0 end,
      started_at = null, break_at = null, second_at = null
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
      elsif m.started_at is not null then
        raise exception 'next_match_playing' using errcode = 'P0001';
      end if;
      update private.tournament_matches set home_id = v_home, away_id = v_away, version = version + 1 where id = m.id;
    end if;
    if m.home_goals is null and v_home is not null and v_away is not null then
      select case when h.withdrawn_at is null and a.withdrawn_at is null then null
          when a.withdrawn_at is null or h.withdrawn_at <= a.withdrawn_at then 'home' else 'away' end into v_out
        from private.tournament_teams h, private.tournament_teams a where h.id = v_home and a.id = v_away;
      if v_out is not null then
        update private.tournament_matches set auto = true, no_show = v_out, home_goals = case v_out when 'home' then 0 else 3 end, away_goals = case v_out when 'home' then 3 else 0 end,
            started_at = null, break_at = null, second_at = null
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

/* In the knockout, a draw needs the penalties too. p_no_show is the team that didn't turn up: it loses 3–0. p_scorers is
   [{side, name, goals}], and null from an app that doesn't know about them: what was written stays, if it still fits. */
create or replace function private.save_tournament_result(p_match_id uuid, p_home integer, p_away integer, p_home_pens integer, p_away_pens integer, p_no_show text, p_version integer, p_scorers jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m private.tournament_matches := private.lock_tournament_match(p_match_id, p_version);
  v_home integer := case p_no_show when 'home' then 0 when 'away' then 3 else p_home end;
  v_away integer := case p_no_show when 'home' then 3 when 'away' then 0 else p_away end;
  v_pens boolean := m.stage <> 'table' and v_home = v_away;
begin
  if v_home is null or v_away is null or v_home not between 0 and 99 or v_away not between 0 and 99 or (p_no_show is not null and p_no_show not in ('home', 'away')) then
    raise exception 'bad_result' using errcode = '23514';
  end if;
  if v_pens and (p_home_pens is null or p_away_pens is null or p_home_pens = p_away_pens or p_home_pens not between 0 and 99 or p_away_pens not between 0 and 99) then
    raise exception 'penalties_needed' using errcode = '23514';
  end if;
  update private.tournament_matches set home_goals = v_home, away_goals = v_away, home_pens = case when v_pens then p_home_pens end, away_pens = case when v_pens then p_away_pens end,
      no_show = p_no_show, auto = false, version = version + 1, written_at = private.clock(), written_by = private.require_user(),
      started_at = null, break_at = null, second_at = null
    where id = m.id;

  if p_no_show is not null then
    delete from private.tournament_scorers where match_id = m.id;
  elsif p_scorers is null then
    delete from private.tournament_scorers s where s.match_id = m.id
      and (select sum(x.goals) from private.tournament_scorers x where x.match_id = m.id and x.team_id = s.team_id) > case when s.team_id = m.home_id then v_home else v_away end;
  else
    if jsonb_typeof(p_scorers) <> 'array' or exists (
      select 1 from jsonb_to_recordset(p_scorers) x (side text, name text, goals integer)
      where x.side is null or x.side not in ('home', 'away') or x.goals is null or x.goals not between 1 and 99 or coalesce(length(btrim(regexp_replace(x.name, '\s+', ' ', 'g'))), 0) not between 1 and 40) then
      raise exception 'bad_result' using errcode = '23514';
    end if;
    delete from private.tournament_scorers where match_id = m.id;
    -- "C" puts capitals first: of "rui" and "Rui", it keeps "Rui".
    insert into private.tournament_scorers (match_id, team_id, name, goals)
      select m.id, case x.side when 'home' then m.home_id else m.away_id end, min(n.name collate "C"), sum(x.goals)
      from jsonb_to_recordset(p_scorers) x (side text, name text, goals integer) cross join lateral (select btrim(regexp_replace(x.name, '\s+', ' ', 'g')) as name) n
      group by x.side, lower(n.name);
    if exists (select 1 from private.tournament_scorers s where s.match_id = m.id group by s.team_id having sum(s.goals) > case when s.team_id = m.home_id then v_home else v_away end) then
      raise exception 'scorers_over_score' using errcode = '23514';
    end if;
  end if;

  perform private.advance_tournament(m.tournament_id);
  perform private.notify_tournament_result(m.id);
end;
$$;

-- ---------- the times: each match takes its minutes and the break ----------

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

  v_step := t.match_minutes + t.break_minutes + t.gap_minutes;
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

/* The days a team plays. Matches that won't happen because someone left don't count. */
create or replace function private.tournament_days(p_entry_id uuid)
returns table (day date, starts_at timestamptz, ends_at timestamptz, to_play boolean)
language sql stable security definer set search_path = ''
as $$
  select private.lisbon_day(m.starts_at),
    -- For a team that comes in halfway through the day, it starts with what's still to come.
    coalesce(min(m.starts_at) filter (where m.starts_at > private.clock()), min(m.starts_at)),
    max(m.starts_at) + make_interval(mins => max(t.match_minutes + t.break_minutes)),
    bool_or(m.home_goals is null and m.starts_at > private.clock())
  from private.tournament_matches m join private.tournaments t on t.id = m.tournament_id
  where p_entry_id in (m.home_id, m.away_id) and not m.auto
  group by 1;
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
      select e.id, m.id, m.starts_at, m.starts_at + make_interval(mins => t.match_minutes + t.break_minutes), o.name, t.name, case when h.home then m.home_pens else m.away_pens end, case when h.home then m.away_pens else m.home_pens end,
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

-- Two more arguments. The old ones go away, or the app wouldn't know which of the two it's calling.
drop function public.plan_tournament(uuid, text, integer, integer, integer, boolean, date, time, time, boolean, integer, integer, integer, boolean);
drop function private.plan_tournament(uuid, text, integer, integer, integer, boolean, date, time, time, boolean, integer, integer, integer, boolean);

/* How it's played, and when. The first time, and with p_shuffle, the teams are drawn. Otherwise they keep their places. */
create function private.plan_tournament(p_id uuid, p_format text, p_legs integer, p_groups integer, p_through integer, p_third boolean, p_starts_on date,
  p_first_time time, p_last_time time, p_weekly boolean, p_pitches integer, p_minutes integer, p_gap integer, p_shuffle boolean, p_parts integer, p_break integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_to_draw(p_id);
  v_teams integer := (select count(*) from private.tournament_teams where tournament_id = p_id);
  -- An app from before this doesn't send them, and its form doesn't show them: what's there stays, and a first draw has no break.
  v_parts integer := coalesce(p_parts, case when t.drawn_at is null then 1 else t.parts end);
begin
  if p_starts_on is null or (p_starts_on <> t.starts_on and p_starts_on not between private.lisbon_today() and private.lisbon_today() + 366) then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  if not coalesce(private.tournament_fits(p_format, v_teams, p_groups, p_through), false) then
    raise exception 'teams_dont_fit' using errcode = 'P0001';
  end if;
  update private.tournaments set format = p_format, legs = p_legs, group_count = p_groups, through_count = p_through, third_place = p_third, starts_on = p_starts_on,
      first_time = p_first_time, last_time = greatest(p_first_time, p_last_time), weekly = p_weekly, pitches = p_pitches, match_minutes = p_minutes, gap_minutes = p_gap,
      parts = v_parts, break_minutes = case v_parts when 1 then 0 else coalesce(p_break, t.break_minutes) end
    where id = p_id;
  if p_shuffle or t.drawn_at is null then
    update private.tournament_teams x set seat = o.seat
      from (select id, row_number() over (order by random()) as seat from private.tournament_teams where tournament_id = p_id) o where x.id = o.id;
  end if;
  perform private.build_tournament(p_id);
end;
$$;

-- ---------- every team hears about a result ----------

/* A team's next match: when, where, and against whom if that's known. Not the one it's playing now. */
create or replace function private.next_tournament_match(p_team_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('starts_at', m.starts_at, 'pitch', m.pitch, 'opponent', o.name)
  from private.tournament_matches m
  left join private.tournament_teams o on o.id = case when m.home_id = p_team_id then m.away_id else m.home_id end
  where p_team_id in (m.home_id, m.away_id) and m.home_goals is null and m.started_at is null
  order by m.starts_at, m.number limit 1;
$$;

/* To the captain of every team in the tournament, not only the two that played: all of them follow the table. When a team
   leaves, only the ones who were going to play it hear, or the others would get one for each of its matches. A corrected
   result goes out again, unless the first was still waiting. Never who scored: the names may be hidden. */
create or replace function private.notify_tournament_result(p_match_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  m private.tournament_matches;
  t private.tournaments;
  v_last jsonb;
  r record;
begin
  select * into m from private.tournament_matches where id = p_match_id;
  select * into t from private.tournaments where id = m.tournament_id;
  perform private.take_back_tournament_alerts('tournament_result', t.id, m.id);
  if m.home_goals is null then
    return;
  end if;
  -- It has been played, so nobody needs its new time.
  perform private.take_back_tournament_alerts('tournament_moved', t.id, m.id);
  for r in
    select distinct on (x.user_id) x.user_id, x.id as team_id from private.tournament_teams x
    where x.tournament_id = t.id and (x.id in (m.home_id, m.away_id) or not m.auto)
      and x.user_id is not null and x.user_id is distinct from (select auth.uid()) and x.withdrawn_at is null
    -- Someone with two teams gets one, about the team that played.
    order by x.user_id, x.id = m.home_id desc, x.id = m.away_id desc, x.seat
  loop
    select n.payload into v_last from public.notifications n
      where n.user_id = r.user_id and n.type = 'tournament_result' and n.payload ->> 'match_id' = m.id::text order by n.created_at desc limit 1;
    continue when v_last @> (private.tournament_score(m) || jsonb_build_object('left', m.auto));
    perform private.queue_tournament_alert(r.user_id, 'tournament_result', t, jsonb_build_object('page', t.code, 'match_id', m.id, 'match', m.number, 'corrected', coalesce(not (v_last ->> 'left')::boolean, false),
        'home', (select name from private.tournament_teams where id = m.home_id), 'away', (select name from private.tournament_teams where id = m.away_id),
        'left', m.auto, 'for_team', r.team_id, 'next', private.next_tournament_match(r.team_id)) || private.tournament_score(m),
      private.next_awake(v_now), private.next_awake(v_now) + interval '1 day');
  end loop;
  perform private.wake_sender();
end;
$$;

/* Whether an alert is still true, and still for this person, when its time comes. */
create or replace function private.tournament_alert_holds(p_alert public.notifications)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_alert.type = 'tournament_requested' then exists (
      select 1 from private.tournament_requests r join private.managers m on m.user_id = p_alert.user_id
      where r.id = (p_alert.payload ->> 'request')::uuid and r.closed_at is null)
    when p_alert.type = 'tournament_published' then exists (
      select 1 from private.tournaments t
      where t.id = (p_alert.payload ->> 'tournament_id')::uuid and t.organiser_id = p_alert.user_id and t.published_at is not null and t.stopped_at is null)
    else exists (
      select 1 from private.tournaments t
      where t.id = (p_alert.payload ->> 'tournament_id')::uuid and t.published_at is not null and t.stopped_at is null
        and (t.cancelled_at is not null) = (p_alert.type = 'tournament_cancelled')
        and case when p_alert.type in ('tournament_result', 'tournament_moved') then exists (
            select 1 from private.tournament_matches m join private.tournament_teams x on x.tournament_id = m.tournament_id
            where m.id = (p_alert.payload ->> 'match_id')::uuid and x.user_id = p_alert.user_id
              -- A result is for every team that's still in. A new time is only for the two that play.
              and (x.id in (m.home_id, m.away_id) or (p_alert.type = 'tournament_result' and x.withdrawn_at is null))
              and case p_alert.type when 'tournament_result' then p_alert.payload @> private.tournament_score(m)
                else m.home_goals is null and m.starts_at = (p_alert.payload ->> 'starts_at')::timestamptz and m.pitch = (p_alert.payload ->> 'pitch')::integer end)
          else (p_alert.type <> 'tournament_matches' or exists (select 1 from private.tournament_matches where tournament_id = t.id))
            and (exists (select 1 from private.tournament_teams where tournament_id = t.id and user_id = p_alert.user_id and withdrawn_at is null)
              or exists (select 1 from private.tournament_helpers where tournament_id = t.id and user_id = p_alert.user_id)) end)
  end;
$$;

-- ---------- what the app reads ----------

/* The public part. Whoever organises it gets this and more, from private.my_tournament(). Nothing here may say who accepted
   an invite, the invites' links, or anything about money. */
create or replace function private.tournament_facts(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('code', case when t.published_at is not null then t.code end, 'name', t.name, 'venue', t.venue, 'address', t.address, 'starts_on', t.starts_on,
    'format', t.format, 'group_count', t.group_count, 'through', t.through_count, 'state', private.tournament_state(t), 'revision', t.revision,
    'last_day', private.lisbon_day(t.ends_at) - 1, 'prizes', to_jsonb(t.prizes), 'match_minutes', t.match_minutes, 'parts', t.parts, 'break_minutes', t.break_minutes,
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'group', x.group_no, 'left', x.withdrawn_at is not null) order by x.group_no, x.seat), '[]')
      from private.tournament_teams x where x.tournament_id = t.id),
    'matches', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'number', m.number, 'stage', m.stage, 'round', m.round, 'group', m.group_no,
          'home', m.home_id, 'away', m.away_id, 'home_from', m.home_from, 'away_from', m.away_from, 'starts_at', m.starts_at, 'pitch', m.pitch,
          'home_goals', m.home_goals, 'away_goals', m.away_goals, 'home_pens', m.home_pens, 'away_pens', m.away_pens, 'no_show', m.no_show, 'version', m.version)
          -- Only for the ones being played: they're few, and a page can have hundreds of matches.
          || case when m.started_at is not null then jsonb_build_object('started_at', m.started_at, 'break_at', m.break_at, 'second_at', m.second_at) else '{}' end
        order by m.starts_at, m.pitch, m.number), '[]')
      from private.tournament_matches m where m.tournament_id = t.id),
    'table', (select coalesce(jsonb_agg(jsonb_build_object('team', r.team_id, 'group', r.group_no, 'played', r.played, 'won', r.won, 'drawn', r.drawn, 'lost', r.lost,
          'goals_for', r.goals_for, 'goals_against', r.goals_against, 'points', r.points, 'place', r.place) order by r.group_no, r.place, x.name), '[]')
      from private.tournament_table(t.id) r join private.tournament_teams x on x.id = r.team_id),
    'podium', (select coalesce(jsonb_object_agg(p.place, p.team_id), '{}') from private.tournament_podium(t.id) p))
  from private.tournaments t where t.id = p_id;
$$;

/* The tournament behind a team's games: the matches of each day, with our score first. Whether the entry is paid is only
   for the captain and the admin. */
create or replace function private.tournament_games(p_team_id uuid, p_event_id uuid)
returns table (event_id uuid, tournament jsonb)
language sql stable security definer set search_path = ''
as $$
  select e.id, jsonb_build_object('name', t.name, 'code', case when t.published_at is not null and t.stopped_at is null then t.code end, 'format', t.format, 'team', x.name,
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'stage', m.stage, 'round', m.round, 'group', m.group_no, 'starts_at', m.starts_at, 'pitch', m.pitch,
            'opponent', o.name, 'from', case when h.home then m.away_from else m.home_from end,
            'us', case when h.home then m.home_goals else m.away_goals end, 'them', case when h.home then m.away_goals else m.home_goals end,
            'us_pens', case when h.home then m.home_pens else m.away_pens end, 'them_pens', case when h.home then m.away_pens else m.home_pens end,
            'no_show', case when m.no_show is not null then case when (m.no_show = 'home') = h.home then 'us' else 'them' end end,
            'playing', m.started_at is not null) order by m.starts_at, m.number), '[]')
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

-- ---------- what the app calls ----------

create function public.run_tournament_match(p_match_id uuid, p_version integer, p_from text, p_to text) returns void
  language sql set search_path = '' as $$ select private.run_tournament_match(p_match_id, p_version, p_from, p_to) $$;
create function public.plan_tournament(p_id uuid, p_format text, p_legs integer, p_groups integer, p_through integer, p_third boolean, p_starts_on date,
  p_first_time time, p_last_time time, p_weekly boolean, p_pitches integer, p_minutes integer, p_gap integer, p_shuffle boolean,
  p_parts integer default null, p_break integer default null) returns void
  language sql set search_path = ''
  as $$ select private.plan_tournament(p_id, p_format, p_legs, p_groups, p_through, p_third, p_starts_on, p_first_time, p_last_time, p_weekly, p_pitches, p_minutes, p_gap, p_shuffle, p_parts, p_break) $$;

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
  private.run_tournament_match(uuid, integer, text, text),
  private.plan_tournament(uuid, text, integer, integer, integer, boolean, date, time, time, boolean, integer, integer, integer, boolean, integer, integer),
  public.run_tournament_match(uuid, integer, text, text),
  public.plan_tournament(uuid, text, integer, integer, integer, boolean, date, time, time, boolean, integer, integer, integer, boolean, integer, integer)
  to authenticated;
