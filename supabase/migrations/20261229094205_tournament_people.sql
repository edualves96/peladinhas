-- M14: tournaments, part 2: people. Who scored, helpers who write the results (such as referees), and the alerts for
-- the captains who have an account. See docs/TOURNAMENTS.md.

-- ---------- tables ----------

/* Null while the organiser hasn't said, and that counts as hidden: some of the players may be under 18. */
alter table private.tournaments add column scorers_public boolean;

/* Who scored in a match, by the name someone wrote: most of these people aren't on 5aside. Goals that nobody is written
   for, such as own goals, are the ones missing here from the score. */
create table private.tournament_scorers (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references private.tournament_matches (id) on delete cascade,
  team_id uuid not null references private.tournament_teams (id) on delete cascade,
  -- Or a shirt number: a referee may not know more than that.
  name text not null check (length(name) between 1 and 40),
  goals smallint not null check (goals between 1 and 99)
);
create unique index tournament_scorers_name_key on private.tournament_scorers (match_id, team_id, lower(name));
create index tournament_scorers_team_idx on private.tournament_scorers (team_id);

/* People the organiser chose to write results. Each one has a link of their own, which works once, for one account. */
create table private.tournament_helpers (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments (id) on delete cascade,
  -- As the organiser wrote it.
  name text not null check (length(name) between 2 and 40),
  code text not null unique,
  user_id uuid references public.profiles (id) on delete cascade,
  joined_at timestamptz,
  created_at timestamptz not null,
  check ((user_id is null) = (joined_at is null))
);
create unique index tournament_helpers_user_key on private.tournament_helpers (tournament_id, user_id);
create index tournament_helpers_user_idx on private.tournament_helpers (user_id);

alter table private.tournament_scorers enable row level security;
alter table private.tournament_helpers enable row level security;

-- ---------- who can change what ----------

create function private.helps_tournament(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.tournament_helpers where tournament_id = p_id and user_id = private.require_user()); $$;

/* What private.lock_tournament() was in part 1. p_helpers lets in whoever helps too, and that's only for the results. */
create function private.lock_open_tournament(p_id uuid, p_helpers boolean)
returns private.tournaments
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments;
begin
  -- From one of its matches or teams, which isn't there any more: it was removed, or the matches were made again.
  if p_id is null then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  select * into t from private.tournaments where id = p_id and deleted_at is null for update;
  if t.id is null or (t.organiser_id is distinct from private.require_user() and not (p_helpers and private.helps_tournament(p_id))) then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  if t.cancelled_at is not null or t.stopped_at is not null or t.ends_at <= private.clock() then
    raise exception 'tournament_closed' using errcode = 'P0001';
  end if;
  update private.tournaments set revision = revision + 1 where id = p_id returning * into t;
  return t;
end;
$$;

/* Locks a tournament for a change by whoever organises it. Every change also gives it a new revision, for the open pages. */
create or replace function private.lock_tournament(p_id uuid)
returns private.tournaments
language plpgsql security definer set search_path = ''
as $$
begin
  return private.lock_open_tournament(p_id, false);
end;
$$;

/* A tournament's match, locked for a result, by the organiser or a helper. p_version is what was on the screen. */
create or replace function private.lock_tournament_match(p_match_id uuid, p_version integer)
returns private.tournament_matches
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_open_tournament((select tournament_id from private.tournament_matches where id = p_match_id), true);
  m private.tournament_matches;
begin
  if t.published_at is null then
    raise exception 'tournament_not_published' using errcode = 'P0001';
  end if;
  select * into m from private.tournament_matches where id = p_match_id;
  if m.id is null or m.version is distinct from p_version or m.home_id is null or m.away_id is null then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  return m;
end;
$$;

/* For what the organiser can still do when it's over, cancelled or off the air, because the page stays up: hide the
   scorers, take a name out, and send a helper away. */
create function private.lock_my_tournament(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_id is null then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  update private.tournaments set revision = revision + 1 where id = p_id and deleted_at is null and organiser_id = private.require_user();
  if not found then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------- helpers ----------

create function private.add_tournament_helper(p_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
  v_name text := btrim(regexp_replace(p_name, '\s+', ' ', 'g'));
begin
  if v_name is null or length(v_name) not between 2 and 40 then
    raise exception 'bad_name' using errcode = '23514';
  end if;
  if (select count(*) from private.tournament_helpers where tournament_id = p_id) >= 10 then
    raise exception 'too_many_helpers' using errcode = 'P0001';
  end if;
  insert into private.tournament_helpers (tournament_id, name, code, created_at) values (p_id, v_name, private.new_tournament_code(), private.clock());
end;
$$;

/* Their link stops working, and so does their access. The results they wrote stay. */
create function private.remove_tournament_helper(p_helper_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_my_tournament((select tournament_id from private.tournament_helpers where id = p_helper_id));
  delete from private.tournament_helpers where id = p_helper_id;
end;
$$;

/* What a helper's link shows after logging in. Nothing, once someone else has used it. */
create function private.tournament_helper_invite(p_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'tournament', t.name, 'venue', t.venue, 'starts_on', t.starts_on, 'organiser', t.organiser_name, 'state', private.tournament_state(t),
    'joined', private.helps_tournament(t.id), 'mine', t.organiser_id is not distinct from private.require_user())
  from private.tournament_helpers h join private.tournaments t on t.id = h.tournament_id
  where h.code = upper(btrim(p_code)) and t.deleted_at is null and (h.user_id is null or h.user_id = private.require_user());
$$;

create function private.accept_tournament_help(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  h private.tournament_helpers;
  t private.tournaments;
begin
  select * into h from private.tournament_helpers where code = upper(btrim(p_code)) for update;
  select * into t from private.tournaments where id = h.tournament_id and deleted_at is null;
  if t.id is null or (h.user_id is not null and h.user_id <> v_user) then
    raise exception 'helper_invite_not_found' using errcode = 'P0001';
  end if;
  -- The organiser trying the link, or someone who already helps, leaves it for whoever it was made for.
  if t.organiser_id = v_user or private.helps_tournament(t.id) then
    return t.id;
  end if;
  if not exists (select 1 from public.profiles where id = v_user) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  if private.tournament_state(t) not in ('draft', 'asked', 'live', 'finished') then
    raise exception 'tournament_closed' using errcode = 'P0001';
  end if;
  update private.tournament_helpers set user_id = v_user, joined_at = private.clock() where id = h.id;
  return t.id;
end;
$$;

create function private.leave_tournament_help(p_id uuid)
returns void
language sql security definer set search_path = ''
as $$ delete from private.tournament_helpers where tournament_id = p_id and user_id = private.require_user(); $$;

-- ---------- who scored ----------

/* Every scorer of a tournament. Only private.tournament_page() decides whether everyone sees them. */
create function private.tournament_scorer_list(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('match', m.number, 'side', case when s.team_id = m.home_id then 'home' else 'away' end, 'name', s.name, 'goals', s.goals)
    order by m.number, s.team_id = m.away_id, s.goals desc, lower(s.name)), '[]')
  from private.tournament_matches m join private.tournament_scorers s on s.match_id = m.id where m.tournament_id = p_id;
$$;

create function private.show_tournament_scorers(p_id uuid, p_show boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_my_tournament(p_id);
  update private.tournaments set scorers_public = p_show is true where id = p_id;
end;
$$;

/* Corrects a name in every match of a team, also joining two that were the same person. Without a new name, it's taken out:
   the goals stay, and nobody is written for them. */
create function private.rename_tournament_scorer(p_team_id uuid, p_name text, p_new_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_new text := nullif(btrim(regexp_replace(p_new_name, '\s+', ' ', 'g')), '');
  v_matches uuid[];
  r record;
begin
  perform private.lock_my_tournament((select tournament_id from private.tournament_teams where id = p_team_id));
  if length(v_new) > 40 then
    raise exception 'too_long' using errcode = '23514';
  end if;
  select array_agg(match_id) into v_matches from private.tournament_scorers where team_id = p_team_id and lower(name) = lower(p_name);
  if v_matches is null then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  for r in delete from private.tournament_scorers where team_id = p_team_id and lower(name) = lower(p_name) returning match_id, goals loop
    if v_new is not null then
      insert into private.tournament_scorers (match_id, team_id, name, goals) values (r.match_id, p_team_id, v_new, r.goals)
        on conflict (match_id, team_id, lower(name)) do update set goals = tournament_scorers.goals + excluded.goals;
    end if;
  end loop;
  -- Written the same way everywhere.
  update private.tournament_scorers set name = v_new where team_id = p_team_id and lower(name) = lower(v_new);
  -- Someone may have one of these matches open, with the old name on the screen.
  update private.tournament_matches set version = version + 1 where id = any (v_matches);
end;
$$;

/* The organiser says at the start whether the names can be seen. An app from before this doesn't ask, so it stays null. */
create function private.create_tournament(p_name text, p_venue text, p_address text, p_starts_on date, p_format text, p_adult boolean, p_show_scorers boolean)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := private.create_tournament(p_name, p_venue, p_address, p_starts_on, p_format, p_adult);
begin
  update private.tournaments set scorers_public = p_show_scorers where id = v_id;
  return v_id;
end;
$$;

-- ---------- alerts: what they say ----------

/* A team's next match: when, where, and against whom if that's known. */
create function private.next_tournament_match(p_team_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('starts_at', m.starts_at, 'pitch', m.pitch, 'opponent', o.name)
  from private.tournament_matches m
  left join private.tournament_teams o on o.id = case when m.home_id = p_team_id then m.away_id else m.home_id end
  where p_team_id in (m.home_id, m.away_id) and m.home_goals is null
  order by m.starts_at, m.number limit 1;
$$;

create function private.tournament_score(m private.tournament_matches)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('home_goals', m.home_goals, 'away_goals', m.away_goals, 'home_pens', m.home_pens, 'away_pens', m.away_pens, 'no_show', m.no_show);
$$;

/* One alert for one person. starts_at is for an app that hasn't updated: it skips alerts it doesn't know, but only if they
   have one. The page's code is "page", because in other alerts "code" is a challenge between teams. */
create function private.queue_tournament_alert(p_user_id uuid, p_type text, t private.tournaments, p_extra jsonb, p_send_after timestamptz, p_expires_at timestamptz)
returns void
language sql security definer set search_path = ''
as $$
  with added as (
    insert into public.notifications (user_id, type, payload, created_at)
      values (p_user_id, p_type, jsonb_build_object('tournament', t.name, 'tournament_id', t.id, 'starts_at', private.clock()) || p_extra, private.clock())
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at) select id, p_send_after, p_expires_at from added;
$$;

/* Takes back the ones that haven't gone out yet, and returns them. */
create function private.take_back_tournament_alerts(p_type text, p_id uuid, p_match_id uuid default null)
returns setof public.notifications
language sql security definer set search_path = ''
as $$
  delete from public.notifications n using private.notification_queue q
    where q.notification_id = n.id and n.type = p_type and n.payload ->> 'tournament_id' = p_id::text
      and (p_match_id is null or n.payload ->> 'match_id' = p_match_id::text) and q.done_at is null and q.leased_until is null
    returning n.*;
$$;

/* Everyone in a tournament with an account, except whoever is changing it: the captains who kept it, and the helpers. */
create function private.tournament_people(p_id uuid)
returns table (user_id uuid, team_id uuid)
language sql stable security definer set search_path = ''
as $$
  select distinct on (x.user_id) x.user_id, x.team_id from (
    select user_id, id as team_id, seat from private.tournament_teams where tournament_id = p_id and withdrawn_at is null
    union all select user_id, null, null from private.tournament_helpers where tournament_id = p_id) x
  where x.user_id is not null and x.user_id is distinct from (select auth.uid())
  order by x.user_id, x.seat nulls last;
$$;

-- ---------- alerts: when there's one ----------

/* To the captains of a match that has a result. A corrected one goes out again, unless the first was still waiting. Never
   who scored: the names may be hidden. */
create function private.notify_tournament_result(p_match_id uuid)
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
    where x.id in (m.home_id, m.away_id) and x.user_id is not null and x.user_id is distinct from (select auth.uid()) and x.withdrawn_at is null
    order by x.user_id, x.id = m.home_id desc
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

/* To the captains of a match that has another time or pitch. It waits 2 minutes, and changing it again meanwhile makes one
   alert, or none if it's back where it was. p_back: a match that wasn't going to be played, because a team had left, is on
   again. */
create function private.notify_tournament_moved(p_match_id uuid, p_was_at timestamptz, p_was_pitch integer, p_back boolean default false)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  m private.tournament_matches;
  t private.tournaments;
  v_pending jsonb;
  r record;
begin
  select * into m from private.tournament_matches where id = p_match_id;
  select * into t from private.tournaments where id = m.tournament_id;
  if t.published_at is null then
    return;
  end if;
  select coalesce(jsonb_object_agg(n.user_id, n.payload), '{}') into v_pending from private.take_back_tournament_alerts('tournament_moved', t.id, m.id) n;
  if m.starts_at <= v_now then
    return;
  end if;
  for r in
    select x.user_id, coalesce((v_pending -> x.user_id::text ->> 'was_starts_at')::timestamptz, p_was_at) as was_at,
      coalesce((v_pending -> x.user_id::text ->> 'was_pitch')::integer, p_was_pitch) as was_pitch,
      p_back or coalesce((v_pending -> x.user_id::text ->> 'back')::boolean, false) as back
    from (select distinct user_id from private.tournament_teams where id in (m.home_id, m.away_id) and withdrawn_at is null) x
    where x.user_id is not null and x.user_id is distinct from (select auth.uid())
      -- Whoever is about to hear that there are matches will hear the right time.
      and not exists (select 1 from public.notifications n join private.notification_queue q on q.notification_id = n.id
        where n.user_id = x.user_id and n.type = 'tournament_matches' and n.payload ->> 'tournament_id' = t.id::text and q.done_at is null)
  loop
    continue when not r.back and r.was_at = m.starts_at and r.was_pitch = m.pitch;
    perform private.queue_tournament_alert(r.user_id, 'tournament_moved', t, jsonb_build_object('page', t.code, 'match_id', m.id, 'match', m.number, 'back', r.back,
        'home', (select name from private.tournament_teams where id = m.home_id), 'away', (select name from private.tournament_teams where id = m.away_id),
        'starts_at', m.starts_at, 'pitch', m.pitch, 'was_starts_at', r.was_at, 'was_pitch', r.was_pitch),
      private.next_awake(v_now + interval '2 minutes'), m.starts_at);
  end loop;
end;
$$;

/* To everyone in a published tournament whose matches were made, or made again. It waits 10 minutes, because whoever draws
   once often draws again. */
create function private.notify_tournament_matches(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_send timestamptz := private.next_awake(private.clock() + interval '10 minutes');
  t private.tournaments;
  r record;
begin
  select * into t from private.tournaments where id = p_id;
  perform private.take_back_tournament_alerts('tournament_matches', p_id);
  perform private.take_back_tournament_alerts('tournament_moved', p_id);
  if t.published_at is null or not exists (select 1 from private.tournament_matches where tournament_id = p_id) then
    return;
  end if;
  for r in select * from private.tournament_people(p_id) where user_id is distinct from t.organiser_id loop
    perform private.queue_tournament_alert(r.user_id, 'tournament_matches', t, jsonb_build_object('again', exists (
          select 1 from public.notifications n where n.user_id = r.user_id and n.type = 'tournament_matches' and n.payload ->> 'tournament_id' = p_id::text))
        || case when r.team_id is null then '{"helper": true}' else jsonb_build_object('page', t.code, 'for_team', r.team_id, 'next', private.next_tournament_match(r.team_id)) end,
      v_send, v_send + interval '3 days');
  end loop;
end;
$$;

create function private.tournament_matches_made()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.notify_tournament_matches(x.tournament_id) from (select distinct tournament_id from made) x;
  return null;
end;
$$;
create trigger tournament_matches_made after insert on private.tournament_matches
  referencing new table as made for each statement execute function private.tournament_matches_made();

create function private.tournament_published()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.notify_tournament_matches(new.id);
  return null;
end;
$$;
create trigger tournaments_published after update of published_at on private.tournaments
  for each row when (old.published_at is null and new.published_at is not null) execute function private.tournament_published();

/* It's off, or on again. Whoever hadn't been told yet doesn't hear about either. Right away if the next match is too close
   for the morning, as with a cancelled game. */
create function private.notify_tournament_cancelled(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_awake timestamptz := private.next_awake(v_now);
  t private.tournaments;
  v_type text;
  v_next timestamptz;
  v_untold uuid[];
  r record;
begin
  select * into t from private.tournaments where id = p_id;
  v_type := case when t.cancelled_at is null then 'tournament_restored' else 'tournament_cancelled' end;
  select coalesce(array_agg(user_id), '{}') into v_untold
    from private.take_back_tournament_alerts(case when t.cancelled_at is null then 'tournament_cancelled' else 'tournament_restored' end, p_id);
  -- When every match has a result, there's nothing left to cancel.
  if t.finished_at is not null then
    return;
  end if;
  v_next := (select min(starts_at) from private.tournament_matches where tournament_id = p_id and home_goals is null and starts_at > v_now);
  for r in select * from private.tournament_people(p_id) where user_id <> all (v_untold) loop
    perform private.queue_tournament_alert(r.user_id, v_type, t, jsonb_build_object('next_at', v_next) || case when r.team_id is null then '{"helper": true}' else jsonb_build_object('page', t.code) end,
      case when v_next < v_awake + interval '2 hours' then v_now else v_awake end, v_awake + interval '2 days');
  end loop;
  perform private.wake_sender();
end;
$$;

-- ---------- the changes from part 1 that now have scorers and alerts ----------

drop function public.save_tournament_result(uuid, integer, integer, integer, integer, integer, text);
drop function private.save_tournament_result(uuid, integer, integer, integer, integer, text, integer);

/* In the knockout, a draw needs the penalties too. p_no_show is the team that didn't turn up: it loses 3–0. p_scorers is
   [{side, name, goals}], and null from an app that doesn't know about them: what was written stays, if it still fits. */
create function private.save_tournament_result(p_match_id uuid, p_home integer, p_away integer, p_home_pens integer, p_away_pens integer, p_no_show text, p_version integer, p_scorers jsonb)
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
      no_show = p_no_show, auto = false, version = version + 1, written_at = private.clock(), written_by = private.require_user()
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

create or replace function private.clear_tournament_result(p_match_id uuid, p_version integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m private.tournament_matches := private.lock_tournament_match(p_match_id, p_version);
begin
  update private.tournament_matches set home_goals = null, away_goals = null, home_pens = null, away_pens = null, no_show = null, auto = false,
      version = version + 1, written_at = null, written_by = null
    where id = m.id;
  delete from private.tournament_scorers where match_id = m.id;
  perform private.advance_tournament(m.tournament_id);
  perform private.notify_tournament_result(m.id);
end;
$$;

/* A team leaves after the first result, and loses 3–0 what it hadn't played. It can be undone. Its opponents hear that they
   won't play, or that they will after all. */
create or replace function private.withdraw_tournament_team(p_team_id uuid, p_left boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id);
  v_off uuid[];
  r record;
begin
  if t.published_at is null then
    raise exception 'tournament_not_published' using errcode = 'P0001';
  end if;
  v_off := array(select id from private.tournament_matches where tournament_id = t.id and auto);
  update private.tournament_teams set withdrawn_at = case when p_left then coalesce(withdrawn_at, private.clock()) end where id = p_team_id;
  perform private.advance_tournament(t.id);
  for r in select id, auto, starts_at, pitch from private.tournament_matches where tournament_id = t.id and p_team_id in (home_id, away_id) and auto <> (id = any (v_off)) loop
    if r.auto then
      perform private.notify_tournament_result(r.id);
    elsif not exists (select 1 from private.take_back_tournament_alerts('tournament_result', t.id, r.id)) then
      perform private.notify_tournament_moved(r.id, r.starts_at, r.pitch, true);
    end if;
  end loop;
end;
$$;

/* Two teams take each other's place in the draw. The times stay. */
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
end;
$$;

/* It's off, and the page says so. It can be on again. Before publishing, there's nothing to cancel: it can be deleted. */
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
end;
$$;

/* Only before it's published. What's left is for the Gestores' record: nothing about who had accepted, or was going to help. */
create or replace function private.delete_tournament(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
begin
  if t.published_at is not null then
    raise exception 'tournament_published' using errcode = 'P0001';
  end if;
  update private.tournaments set deleted_at = private.clock() where id = p_id;
  update private.tournament_teams set accepted_at = null, accepted_by = null, user_id = null, team_id = null where tournament_id = p_id;
  delete from private.tournament_helpers where tournament_id = p_id;
  update private.tournament_requests set closed_at = private.clock(), outcome = 'withdrawn' where tournament_id = p_id and closed_at is null;
end;
$$;

-- ---------- who sees what ----------

/* Open to everyone who has the link. p_seen is the revision already on the screen: if it's still that one, the answer is
   short. "scorers" is null when they're hidden, which they also are once there's no organiser left to hide them. */
create or replace function private.tournament_page(p_code text, p_seen integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  t private.tournaments;
begin
  select * into t from private.tournaments where code = upper(btrim(p_code)) and published_at is not null and stopped_at is null;
  if t.id is null then
    return null;
  end if;
  return case when t.revision = p_seen then jsonb_build_object('same', true)
    else private.tournament_facts(t.id) || jsonb_build_object('scorers', case when t.scorers_public and t.organiser_id is not null then private.tournament_scorer_list(t.id) end) end;
end;
$$;

/* The ones I organise, the ones I help with, and the ones my team is in. */
create or replace function private.my_tournaments()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x.item order by x.done, x.starts_on, x.created_at), '[]') from (
    select jsonb_build_object('id', t.id, 'code', case when t.published_at is not null and t.stopped_at is null then t.code end, 'name', t.name, 'venue', t.venue, 'starts_on', t.starts_on,
        'state', s.state, 'mine', t.organiser_id is not distinct from private.require_user(), 'helper', private.helps_tournament(t.id),
        'teams', (select count(*) from private.tournament_teams where tournament_id = t.id),
        'team', (select name from private.tournament_teams where tournament_id = t.id and user_id = private.require_user() order by accepted_at limit 1)) as item,
      s.state in ('finished', 'ended', 'cancelled', 'stopped') as done, t.starts_on, t.created_at
    from private.tournaments t cross join lateral (select private.tournament_state(t) as state) s
    where t.deleted_at is null and t.id in (
      select id from private.tournaments where organiser_id = private.require_user()
      union all select tournament_id from private.tournament_helpers where user_id = private.require_user()
      union all select tournament_id from private.tournament_teams where user_id = private.require_user())) x;
$$;

/* For the organiser, everything. For a helper, once it's published, what everyone sees and the scorers: never the invites,
   who accepted them, the other helpers, or anything about money. */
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

-- ---------- the sender ----------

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
    'result_missing', 'result_written', 'result_disputed', 'result_confirmed',
    'tournament_requested', 'tournament_published', 'tournament_matches', 'tournament_moved', 'tournament_result', 'tournament_cancelled', 'tournament_restored'));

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
            select 1 from private.tournament_matches m join private.tournament_teams x on x.id in (m.home_id, m.away_id)
            where m.id = (p_alert.payload ->> 'match_id')::uuid and x.user_id = p_alert.user_id
              and case p_alert.type when 'tournament_result' then p_alert.payload @> private.tournament_score(m)
                else m.home_goals is null and m.starts_at = (p_alert.payload ->> 'starts_at')::timestamptz and m.pitch = (p_alert.payload ->> 'pitch')::integer end)
          else (p_alert.type <> 'tournament_matches' or exists (select 1 from private.tournament_matches where tournament_id = t.id))
            and (exists (select 1 from private.tournament_teams where tournament_id = t.id and user_id = p_alert.user_id and withdrawn_at is null)
              or exists (select 1 from private.tournament_helpers where tournament_id = t.id and user_id = p_alert.user_id)) end)
  end;
$$;

/* As before, with the new tournament alerts. The two about publishing still go by email too. The others only go by email to
   who has no notifications on, and only when someone could turn up for nothing: a match day has too many results for the
   60 emails there are. */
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
  -- Two things may still go out: a game or a tournament that's cancelled when it's about to start, and the
  -- message someone is waiting for after turning notifications on.
  update private.notification_queue q set send_after = v_awake
    from public.notifications n left join public.events e on e.id = n.event_id
    where v_awake > v_now and n.id = q.notification_id
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now
      and n.type <> 'push_on'
      and (n.type <> 'event_cancelled' or coalesce(e.starts_at, q.expires_at) >= v_awake + interval '2 hours')
      and (n.type <> 'tournament_cancelled' or coalesce((n.payload ->> 'next_at')::timestamptz, 'infinity') >= v_awake + interval '2 hours');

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
    where q.notification_id = n.id and n.type like 'tournament_%' and not private.tournament_alert_holds(n)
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

  update public.notifications n set payload = n.payload || jsonb_build_object('next', private.next_tournament_match((n.payload ->> 'for_team')::uuid))
    where n.type in ('tournament_matches', 'tournament_result') and n.payload ? 'for_team' and n.id = any (v_ids);

  with ready as (
    select n.id, n.type, n.event_id, n.poll_id, n.expense_id, n.payload, n.created_at, d.devices,
      greatest(60, least(259200, extract(epoch from q.expires_at - v_now)))::integer as ttl,
      case when n.type like 'plan_%' or n.type in ('tournament_requested', 'tournament_published') then u.email
        when d.devices is null and p.email_alerts and (n.type in ('tournament_cancelled', 'tournament_restored')
          or (n.type = 'tournament_moved' and least((n.payload ->> 'starts_at')::timestamptz, (n.payload ->> 'was_starts_at')::timestamptz) < v_now + interval '24 hours')) then u.email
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

create function public.add_tournament_helper(p_id uuid, p_name text) returns void
  language sql set search_path = '' as $$ select private.add_tournament_helper(p_id, p_name) $$;
create function public.remove_tournament_helper(p_helper_id uuid) returns void
  language sql set search_path = '' as $$ select private.remove_tournament_helper(p_helper_id) $$;
create function public.tournament_helper_invite(p_code text) returns jsonb
  language sql stable set search_path = '' as $$ select private.tournament_helper_invite(p_code) $$;
create function public.accept_tournament_help(p_code text) returns uuid
  language sql set search_path = '' as $$ select private.accept_tournament_help(p_code) $$;
create function public.leave_tournament_help(p_id uuid) returns void
  language sql set search_path = '' as $$ select private.leave_tournament_help(p_id) $$;
create function public.show_tournament_scorers(p_id uuid, p_show boolean) returns void
  language sql set search_path = '' as $$ select private.show_tournament_scorers(p_id, p_show) $$;
create function public.rename_tournament_scorer(p_team_id uuid, p_name text, p_new_name text) returns void
  language sql set search_path = '' as $$ select private.rename_tournament_scorer(p_team_id, p_name, p_new_name) $$;

-- These two got one more argument. The old ones go, or a call from an app that hasn't updated could mean either.
create function public.save_tournament_result(p_match_id uuid, p_home integer, p_away integer, p_version integer, p_home_pens integer default null, p_away_pens integer default null, p_no_show text default null,
  p_scorers jsonb default null) returns void
  language sql set search_path = '' as $$ select private.save_tournament_result(p_match_id, p_home, p_away, p_home_pens, p_away_pens, p_no_show, p_version, p_scorers) $$;
drop function public.create_tournament(text, text, text, date, text, boolean);
create function public.create_tournament(p_name text, p_venue text, p_address text, p_starts_on date, p_format text, p_adult boolean, p_show_scorers boolean default null) returns uuid
  language sql set search_path = '' as $$ select private.create_tournament(p_name, p_venue, p_address, p_starts_on, p_format, p_adult, p_show_scorers) $$;

-- ---------- grants ----------

revoke all on private.tournament_scorers, private.tournament_helpers from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
-- Now it's only the first step of the one with 7 arguments.
revoke execute on function private.create_tournament(text, text, text, date, text, boolean) from authenticated;

-- The only three things a logged-out visitor can do in this database, as before: EVERY LATER MIGRATION that repeats the two
-- revokes above has to repeat this grant too, or the tournaments' public pages stop working.
grant usage on schema private to anon;
grant execute on function
  private.tournament_page(text, integer), private.tournament_invite(text), private.accept_tournament_invite(text, text),
  public.tournament_page(text, integer), public.tournament_invite(text), public.accept_tournament_invite(text, text)
  to anon, authenticated;

grant execute on function
  private.add_tournament_helper(uuid, text),
  private.remove_tournament_helper(uuid),
  private.tournament_helper_invite(text),
  private.accept_tournament_help(text),
  private.leave_tournament_help(uuid),
  private.show_tournament_scorers(uuid, boolean),
  private.rename_tournament_scorer(uuid, text, text),
  private.create_tournament(text, text, text, date, text, boolean, boolean),
  private.save_tournament_result(uuid, integer, integer, integer, integer, text, integer, jsonb),
  public.add_tournament_helper(uuid, text),
  public.remove_tournament_helper(uuid),
  public.tournament_helper_invite(text),
  public.accept_tournament_help(text),
  public.leave_tournament_help(uuid),
  public.show_tournament_scorers(uuid, boolean),
  public.rename_tournament_scorer(uuid, text, text),
  public.create_tournament(text, text, text, date, text, boolean, boolean),
  public.save_tournament_result(uuid, integer, integer, integer, integer, integer, text, jsonb)
  to authenticated;
