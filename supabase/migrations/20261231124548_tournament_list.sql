-- M17 — Everyone's list of tournaments: what's on, what's coming up and what has just ended. See docs/TOURNAMENTS.md.
--
-- Until now a tournament was only for whoever had its link. Being on this list is a choice of its own, made by the organiser.
-- It's for people with an account: a logged-out visitor can still do exactly three things in this database.

-- ---------- tables ----------

/* Whether it's on everyone's list. Null until the organiser says, and null counts as no. */
alter table private.tournaments add column listed boolean;

-- ---------- the organiser ----------

/* Two things the organiser says at the start: whether the names of who scores can be seen, and whether it's on the list.
   An app from before doesn't ask, so they stay null. */
drop function public.create_tournament(text, text, text, date, text, boolean, boolean);
drop function private.create_tournament(text, text, text, date, text, boolean, boolean);
create function private.create_tournament(p_name text, p_venue text, p_address text, p_starts_on date, p_format text, p_adult boolean, p_show_scorers boolean, p_listed boolean)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := private.create_tournament(p_name, p_venue, p_address, p_starts_on, p_format, p_adult);
begin
  update private.tournaments set scorers_public = p_show_scorers, listed = p_listed where id = v_id;
  return v_id;
end;
$$;

/* At any time, also when it's over. */
create function private.list_tournament(p_id uuid, p_listed boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.lock_my_tournament(p_id);
  update private.tournaments set listed = p_listed is true where id = p_id;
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
    'listed', t.listed, 'listed', t.listed, 'entry_cents', t.entry_cents, 'paid', (select coalesce(jsonb_object_agg(x.id, x.paid_at), '{}') from private.tournament_teams x where x.tournament_id = p_id and x.paid_at is not null),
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
-- ---------- the list ----------

/* The tournaments on the list, and where each one goes: "now", "soon" or "over". The 3–0 of a team that left doesn't count as
   having begun. Gone: a week after the last match or result of one that was left halfway, and 30 days after the end. */
create function private.listed_tournaments()
returns table (tournament_id uuid, phase text, first_day date, last_day date, order_no bigint)
language sql stable security definer set search_path = ''
as $$
  select x.id, x.phase, x.first_day, x.last_day,
    row_number() over (partition by x.phase order by x.playing desc, case when x.phase = 'soon' then x.first_at end, x.last_news desc nulls last, x.first_at, x.id)
  from (
    select t.id, d.playing, coalesce(d.first_day, t.starts_on) as first_day, coalesce(d.last_day, t.starts_on) as last_day,
      coalesce(d.first_at, private.lisbon_time(t.starts_on, t.first_time)) as first_at, coalesce(t.finished_at, d.written_at) as last_news,
      case
        when t.finished_at is not null or d.played then 'over'
        when d.begun or d.first_day <= private.lisbon_today() then 'now'
        when coalesce(d.first_day, t.starts_on) >= private.lisbon_today() then 'soon' end as phase
    from private.tournaments t
    cross join lateral (
      select min(m.starts_at) as first_at, private.lisbon_day(min(m.starts_at)) as first_day, private.lisbon_day(max(m.starts_at)) as last_day, max(m.written_at) as written_at,
        coalesce(bool_or(m.started_at is not null), false) as playing,
        coalesce(bool_or(m.started_at is not null or (m.home_goals is not null and not m.auto)), false) as begun,
        coalesce(bool_and(m.home_goals is not null), false) as played
      from private.tournament_matches m where m.tournament_id = t.id) d
    -- Without an organiser there's nobody left to take it out.
    where t.listed and t.organiser_id is not null and private.tournament_state(t) in ('live', 'finished')) x
  where case x.phase
    when 'over' then x.last_news > private.clock() - interval '30 days'
    when 'now' then greatest(x.last_day, private.lisbon_day(x.last_news)) >= private.lisbon_today() - 7
    else x.phase is not null end;
$$;

/* What one card shows, and no more: while it's on, the matches being played, the next two and the last three results; once it's
   over, the first places and the final. Matches look the same as in private.tournament_facts(). Scorers only when everyone
   sees them, as in private.tournament_page(). Nothing here may say who organises it, who accepted an invite, or anything
   about money. */
create function private.tournament_card(p_id uuid, p_phase text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with t as (select * from private.tournaments where id = p_id),
  shown as (
    select m.* from private.tournament_matches m where m.tournament_id = p_id and p_phase = 'now' and m.started_at is not null
    union all (select m.* from private.tournament_matches m where m.tournament_id = p_id and p_phase = 'now' and m.started_at is null and m.home_goals is null
      order by m.starts_at, m.pitch, m.number limit 2)
    union all (select m.* from private.tournament_matches m where m.tournament_id = p_id and p_phase = 'now' and m.home_goals is not null and not m.auto
      order by m.starts_at desc, m.number desc limit 3)
    union all select m.* from private.tournament_matches m where m.tournament_id = p_id and p_phase = 'over' and m.stage = 'knockout' and m.round = 2
  ),
  places as (select p.place, p.team_id from private.tournament_podium(p_id) p where p_phase = 'over' and p.place <= 3),
  -- The same name in the same team is the same person, whatever the capitals. Of "rui" and "Rui", it shows "Rui".
  people as (
    select s.team_id, min(s.name collate "C") as name, sum(s.goals) as goals, rank() over (order by sum(s.goals) desc) as place
    from t join private.tournament_matches m on m.tournament_id = t.id join private.tournament_scorers s on s.match_id = m.id
    where t.scorers_public and t.organiser_id is not null group by s.team_id, lower(s.name)
  )
  select jsonb_build_object('code', t.code, 'name', t.name, 'venue', t.venue, 'format', t.format, 'state', private.tournament_state(t.*::private.tournaments),
    'match_minutes', t.match_minutes, 'parts', t.parts, 'break_minutes', t.break_minutes,
    'team_count', (select count(*) from private.tournament_teams where tournament_id = t.id),
    'matches', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'number', m.number, 'stage', m.stage, 'round', m.round, 'group', m.group_no,
          'home', m.home_id, 'away', m.away_id, 'home_from', m.home_from, 'away_from', m.away_from, 'starts_at', m.starts_at, 'pitch', m.pitch,
          'home_goals', m.home_goals, 'away_goals', m.away_goals, 'home_pens', m.home_pens, 'away_pens', m.away_pens, 'no_show', m.no_show, 'version', m.version)
          || case when m.started_at is not null then jsonb_build_object('started_at', m.started_at, 'break_at', m.break_at, 'second_at', m.second_at) else '{}' end
        order by m.starts_at, m.pitch, m.number), '[]') from shown m),
    'podium', (select coalesce(jsonb_object_agg(place, team_id), '{}') from places),
    -- Of those matches.
    'scorers', case when t.scorers_public and t.organiser_id is not null then
      (select coalesce(jsonb_agg(s order by (s ->> 'match')::integer, n), '[]') from jsonb_array_elements(private.tournament_scorer_list(t.id)) with ordinality x (s, n)
        where (s ->> 'match')::integer in (select number from shown)) end,
    -- Who scored the most. With more than three people level, such as after the first match, it says nothing.
    'best', (select jsonb_agg(jsonb_build_object('team', team_id, 'name', name, 'goals', goals) order by lower(name)) from people where place = 1 having count(*) <= 3),
    -- Only the ones named above.
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) order by x.name), '[]') from private.tournament_teams x
      where x.tournament_id = t.id and (x.id in (select home_id from shown union select away_id from shown) or x.id in (select team_id from places)
        or x.id in (select team_id from people where place = 1))))
  from t;
$$;

/* For anyone with an account. */
create function private.tournament_list()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_user();
  return (select coalesce(jsonb_agg(private.tournament_card(l.tournament_id, l.phase) || jsonb_build_object('phase', l.phase, 'first_day', l.first_day, 'last_day', l.last_day)
      order by l.order_no), '[]')
    from private.listed_tournaments() l where l.order_no <= 30);
end;
$$;

-- ---------- what the app calls ----------

create function public.create_tournament(p_name text, p_venue text, p_address text, p_starts_on date, p_format text, p_adult boolean, p_show_scorers boolean default null, p_listed boolean default null) returns uuid
  language sql set search_path = '' as $$ select private.create_tournament(p_name, p_venue, p_address, p_starts_on, p_format, p_adult, p_show_scorers, p_listed) $$;
create function public.list_tournament(p_id uuid, p_listed boolean) returns void
  language sql set search_path = '' as $$ select private.list_tournament(p_id, p_listed) $$;
create function public.tournament_list() returns jsonb
  language sql stable set search_path = '' as $$ select private.tournament_list() $$;

-- ---------- grants ----------

-- New functions start out callable by everyone (PUBLIC). Only these are new, so the three that are open to visitors stay as they are.
revoke execute on function
  private.create_tournament(text, text, text, date, text, boolean, boolean, boolean), private.list_tournament(uuid, boolean),
  private.listed_tournaments(), private.tournament_card(uuid, text), private.tournament_list(),
  public.create_tournament(text, text, text, date, text, boolean, boolean, boolean), public.list_tournament(uuid, boolean), public.tournament_list()
  from public, anon;

grant execute on function
  private.create_tournament(text, text, text, date, text, boolean, boolean, boolean), private.list_tournament(uuid, boolean), private.tournament_list(),
  public.create_tournament(text, text, text, date, text, boolean, boolean, boolean), public.list_tournament(uuid, boolean), public.tournament_list()
  to authenticated;
