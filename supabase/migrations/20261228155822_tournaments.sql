-- M13 — Tournaments, part 1: create and play. The rules are in docs/TOURNAMENTS.md.
--
-- Everything is worked out here: the draw, the times, the tables, and who goes through. The app only shows it.
-- Three functions are open to people without an account (see the grants at the end): the public page and the invites.

-- ---------- tables ----------

/* A tournament is never deleted, only marked: this is also the record of every tournament that the Gestores see. */
create table private.tournaments (
  id uuid primary key default gen_random_uuid(),
  -- The public page's link.
  code text not null unique,
  organiser_id uuid references public.profiles (id) on delete set null,
  organiser_name text not null,
  name text not null check (length(name) between 3 and 60),
  venue text not null check (length(venue) between 2 and 80),
  address text not null default '' check (length(address) <= 120),
  starts_on date not null,
  format text not null check (format in ('league', 'knockout', 'groups')),
  -- League: everyone plays everyone once or twice.
  legs smallint not null default 1 check (legs in (1, 2)),
  -- Groups: how many, and how many teams go through from each.
  group_count smallint not null default 2 check (group_count in (2, 4, 8)),
  through_count smallint not null default 2 check (through_count in (1, 2, 4)),
  third_place boolean not null default true,
  -- The times: from the first hour until the hour of the day's last match, and then the next day. Or a round a week.
  first_time time not null default '10:00',
  last_time time not null default '19:00',
  weekly boolean not null default false,
  pitches smallint not null default 1 check (pitches between 1 and 10),
  match_minutes smallint not null default 30 check (match_minutes between 5 and 120),
  gap_minutes smallint not null default 5 check (gap_minutes between 0 and 60),
  -- The first is for the first place.
  prizes text[] not null default '{}' check (cardinality(prizes) <= 10),
  drawn_at timestamptz,
  -- How many teams were paid for. Null until it's published.
  places smallint check (places between 10 and 32 and places % 2 = 0),
  published_at timestamptz,
  ends_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  -- Taken off the air by a Gestor.
  stopped_at timestamptz,
  deleted_at timestamptz,
  -- Goes up with every change, so that an open page knows whether there's anything new.
  revision integer not null default 1,
  -- When the organiser said they're 18 or older.
  adult_at timestamptz not null,
  created_at timestamptz not null,
  check (last_time >= first_time),
  check ((published_at is null) = (ends_at is null)),
  check ((published_at is null) = (places is null)),
  check (deleted_at is null or published_at is null)
);
create index tournaments_organiser_idx on private.tournaments (organiser_id);

create table private.tournament_teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments (id) on delete cascade,
  -- As the organiser wrote it. A team on 5aside keeps its own name.
  name text not null check (length(name) between 2 and 40),
  -- The invite's link.
  code text not null unique,
  -- The order of the draw.
  seat smallint not null check (seat between 1 and 32),
  group_no smallint check (group_no between 1 and 8),
  accepted_at timestamptz,
  accepted_by text check (length(accepted_by) between 2 and 40),
  -- The organiser said they're in, without an answer to the invite.
  confirmed boolean not null default false,
  -- Whoever accepted, once they have an account, and their team on 5aside (part 3).
  user_id uuid references public.profiles (id) on delete set null,
  team_id uuid references public.teams (id) on delete set null,
  withdrawn_at timestamptz,
  -- The organiser's choice between teams that nothing else separates. It only counts while the same ones are level.
  tie_rank smallint,
  tie_with uuid[],
  created_at timestamptz not null,
  unique (tournament_id, seat) deferrable initially immediate,
  check ((accepted_at is null) = (accepted_by is null))
);
create unique index tournament_teams_name_key on private.tournament_teams (tournament_id, lower(name));
create index tournament_teams_user_idx on private.tournament_teams (user_id);
create index tournament_teams_team_idx on private.tournament_teams (team_id);

create table private.tournament_matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments (id) on delete cascade,
  number smallint not null,
  stage text not null check (stage in ('table', 'knockout', 'third')),
  -- In a table, the round. In the knockout, how many teams are left: 8 is a quarter-final, and 2 the final.
  round smallint not null,
  group_no smallint,
  -- Null until it's known who plays. Then "W7" is whoever won match 7, "L7" whoever lost it, and "1A" the first of group A.
  home_id uuid references private.tournament_teams (id) on delete cascade,
  away_id uuid references private.tournament_teams (id) on delete cascade,
  home_from text,
  away_from text,
  starts_at timestamptz not null,
  pitch smallint not null check (pitch between 1 and 10),
  home_goals smallint check (home_goals between 0 and 99),
  away_goals smallint check (away_goals between 0 and 99),
  home_pens smallint check (home_pens between 0 and 99),
  away_pens smallint check (away_pens between 0 and 99),
  -- Which team didn't turn up, and lost 3–0.
  no_show text check (no_show in ('home', 'away')),
  -- Nobody wrote it: one of the teams left the tournament.
  auto boolean not null default false,
  version integer not null default 0,
  written_at timestamptz,
  written_by uuid references public.profiles (id) on delete set null,
  unique (tournament_id, number),
  check ((home_goals is null) = (away_goals is null)),
  check ((home_pens is null) = (away_pens is null)),
  check (home_pens is null or (stage <> 'table' and home_goals = away_goals and home_pens <> away_pens)),
  check (home_goals is not null or (no_show is null and not auto))
);
create index tournament_matches_home_idx on private.tournament_matches (home_id);
create index tournament_matches_away_idx on private.tournament_matches (away_id);
create index tournament_matches_written_idx on private.tournament_matches (written_by);

/* Money the organiser paid 5aside. Never what the teams pay the organiser. On its own, because a plan payment always
   gives a team months or places, and this must never do that. */
create table private.tournament_payments (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments (id) on delete cascade,
  payer_id uuid references public.profiles (id) on delete set null,
  payer_name text not null,
  -- How many teams it paid for in total.
  places smallint not null check (places between 10 and 32),
  amount_cents integer not null check (amount_cents between 0 and 100000),
  -- They asked for it to start right away. Null when a Gestor activated it without a request.
  consent_at timestamptz,
  paid_at timestamptz not null,
  refunded_at timestamptz,
  refunded_cents integer check (refunded_cents between 0 and amount_cents),
  check ((refunded_at is null) = (refunded_cents is null))
);
create index tournament_payments_tournament_idx on private.tournament_payments (tournament_id, paid_at);
create index tournament_payments_payer_idx on private.tournament_payments (payer_id);

/* "Pedir publicação", while there are no online payments. Also for more teams, once it's published. */
create table private.tournament_requests (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references private.tournaments (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  places smallint not null check (places between 10 and 32),
  cents integer not null check (cents > 0),
  consent_at timestamptz not null,
  created_at timestamptz not null,
  closed_at timestamptz,
  outcome text check (outcome in ('activated', 'dismissed', 'replaced', 'withdrawn')),
  check ((closed_at is null) = (outcome is null))
);
create unique index tournament_requests_open_key on private.tournament_requests (tournament_id) where closed_at is null;
create index tournament_requests_tournament_idx on private.tournament_requests (tournament_id, created_at);
create index tournament_requests_user_idx on private.tournament_requests (user_id);

alter table private.tournaments enable row level security;
alter table private.tournament_teams enable row level security;
alter table private.tournament_matches enable row level security;
alter table private.tournament_payments enable row level security;
alter table private.tournament_requests enable row level security;

/* What a Gestor does to a tournament goes to the same record as the rest. */
alter table private.manager_log
  drop constraint manager_log_action_check,
  add constraint manager_log_action_check check (action in ('activated', 'freed', 'ended', 'refunded', 'dismissed', 'manager_added', 'manager_removed',
    'tournament_activated', 'tournament_more', 'tournament_refunded', 'tournament_dismissed', 'tournament_stopped', 'tournament_resumed')),
  add column tournament_id uuid references private.tournaments (id) on delete set null,
  add column tournament_name text,
  add column places smallint;
create index manager_log_tournament_idx on private.manager_log (tournament_id, at desc);

-- ---------- the draw and the times ----------

/* €10 up to 10 teams, and €1 more for every 2 after that. An odd number pays like the next even one. */
create function private.tournament_cents(p_teams integer)
returns integer
language sql immutable set search_path = ''
as $$ select 1000 + 100 * ((greatest(p_teams, 10) - 10 + 1) / 2) $$;

/* Whether that many teams can play it that way. In groups, each has at least 3 teams and someone goes out. */
create function private.tournament_fits(p_format text, p_teams integer, p_groups integer, p_through integer)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_teams between 2 and 32 and (p_format <> 'groups' or (p_teams / p_groups >= 3 and p_through < p_teams / p_groups));
$$;

/* Every match, by the teams' seats in the draw. Seats go around the groups: with 2 groups, seat 1 is in A, 2 in B, 3 in A.
   In a straight knockout, the first seats skip the first round when there aren't enough teams to fill it. */
create function private.tournament_fixtures(p_format text, p_teams integer, p_legs integer, p_groups integer, p_through integer, p_third boolean)
returns table (number integer, stage text, round integer, group_no integer, home_seat integer, away_seat integer, home_from text, away_from text)
language plpgsql immutable set search_path = ''
as $$
#variable_conflict use_variable
declare
  v_groups integer := case p_format when 'groups' then p_groups when 'league' then 1 else 0 end;
  v_most integer; -- teams in the biggest group, with one place more if that's odd: whoever gets it rests
  v_rounds integer;
  v_size integer;
  v_even integer;
  v_a integer;
  v_b integer;
  -- The knockout's places, two by two: "s3" is seat 3, "1A" the first of group A, "W7" the winner of match 7, and null nobody.
  v_places text[];
  v_next text[];
  v_order integer[] := array[1];
  v_home text;
  v_away text;
begin
  number := 0;

  if v_groups > 0 then
    v_most := (p_teams + v_groups - 1) / v_groups;
    v_most := v_most + v_most % 2;
    v_rounds := v_most - 1;
    stage := 'table';
    for r in 0 .. v_rounds * (case p_format when 'league' then p_legs else 1 end) - 1 loop
      round := r + 1;
      for g in 1 .. v_groups loop
        group_no := g;
        v_size := (p_teams + v_groups - g) / v_groups;
        v_even := v_size + v_size % 2;
        continue when r % v_rounds >= v_even - 1; -- a smaller group ends sooner
        for i in 0 .. v_even / 2 - 1 loop
          v_a := (r % v_rounds + i) % (v_even - 1);
          v_b := case when i = 0 then v_even - 1 else (r % v_rounds + v_even - 1 - i) % (v_even - 1) end;
          continue when v_b >= v_size or v_a >= v_size;
          -- Taking turns at being the first team, and the other way around the second time they meet.
          if (case when i = 0 then r % v_rounds % 2 = 1 else i % 2 = 1 end) <> (r >= v_rounds) then
            select v_b, v_a into v_a, v_b;
          end if;
          number := number + 1;
          home_seat := v_a * v_groups + g;
          away_seat := v_b * v_groups + g;
          return next;
        end loop;
      end loop;
    end loop;
  end if;

  if p_format = 'league' then
    return;
  elsif p_format = 'groups' then
    -- Two teams from the same group are as far apart as they can be.
    v_places := case p_through
      when 1 then (array['1A', '1B', '1C', '1D', '1E', '1F', '1G', '1H'])[1 : p_groups]
      when 2 then case p_groups
        when 2 then array['1A', '2B', '1B', '2A']
        when 4 then array['1A', '2B', '1C', '2D', '1B', '2A', '1D', '2C']
        else array['1A', '2B', '1C', '2D', '1E', '2F', '1G', '2H', '1B', '2A', '1D', '2C', '1F', '2E', '1H', '2G'] end
      else case p_groups
        when 2 then array['1A', '4B', '2B', '3A', '1B', '4A', '2A', '3B']
        else array['1A', '4B', '2D', '3C', '1C', '4D', '2B', '3A', '1B', '4A', '2C', '3D', '1D', '4C', '2A', '3B'] end
      end;
  else
    while cardinality(v_order) < p_teams loop
      v_order := (select array_agg(x.seat order by o.i, x.second) from unnest(v_order) with ordinality o (seat, i),
        lateral (values (o.seat, 0), (2 * cardinality(v_order) + 1 - o.seat, 1)) x (seat, second));
    end loop;
    v_places := (select array_agg(case when o.seat <= p_teams then 's' || o.seat end order by o.i) from unnest(v_order) with ordinality o (seat, i));
  end if;

  group_no := null;
  while cardinality(v_places) > 1 loop
    v_size := cardinality(v_places);
    v_next := '{}';
    for i in 1 .. v_size / 2 loop
      v_home := v_places[2 * i - 1];
      v_away := v_places[2 * i];
      if v_home is null or v_away is null then
        v_next := array_append(v_next, coalesce(v_home, v_away));
        continue;
      end if;
      number := number + 1;
      stage := 'knockout';
      round := v_size;
      home_seat := case when v_home like 's%' then substr(v_home, 2)::integer end;
      away_seat := case when v_away like 's%' then substr(v_away, 2)::integer end;
      home_from := case when v_home not like 's%' then v_home end;
      away_from := case when v_away not like 's%' then v_away end;
      return next;
      v_next := array_append(v_next, 'W' || number);
    end loop;
    -- Only if both semi-finals are played: with 3 teams, one of them goes straight to the final.
    if v_size = 4 and p_third and v_next[1] like 'W%' and v_next[2] like 'W%' then
      number := number + 1;
      stage := 'third';
      round := 2;
      home_seat := null;
      away_seat := null;
      home_from := 'L' || substr(v_next[1], 2);
      away_from := 'L' || substr(v_next[2], 2);
      return next;
    end if;
    v_places := v_next;
  end loop;
end;
$$;

/* When and where each of those matches is played: the day it falls on, its turn that day, and the pitch. A team never has
   two at the same time, each round of the knockout waits for what it depends on, and the final is played on its own.
   p_per_day is how many matches fit on one pitch in a day. Weekly, each round has its own week, however long it takes. */
create function private.tournament_times(p_format text, p_teams integer, p_legs integer, p_groups integer, p_through integer, p_third boolean,
  p_weekly boolean, p_pitches integer, p_per_day integer)
returns table (number integer, day integer, turn integer, pitch integer)
language plpgsql immutable set search_path = ''
as $$
#variable_conflict use_variable
declare
  v_match record;
  v_week integer := -1;
  v_turn integer;
  v_from integer := 0; -- the first turn this match may have
  v_latest integer := -1;
  v_last integer[] := array_fill(-1, array[p_teams]); -- each team's latest turn
  v_used integer[] := '{}'; -- how many matches each turn already has
  v_week_of text;
  v_stage_of text;
begin
  for v_match in select * from private.tournament_fixtures(p_format, p_teams, p_legs, p_groups, p_through, p_third) f order by f.number loop
    if p_weekly and v_week_of is distinct from (v_match.stage = 'table')::text || v_match.round then
      v_week_of := (v_match.stage = 'table')::text || v_match.round;
      v_week := v_week + 1;
      v_from := 0;
      v_latest := -1;
      v_last := array_fill(-1, array[p_teams]);
      v_used := '{}';
    end if;
    if v_match.stage <> 'table' and v_stage_of is distinct from v_match.stage || v_match.round then
      v_stage_of := v_match.stage || v_match.round;
      v_from := v_latest + 1;
    end if;

    v_turn := v_from;
    if v_match.stage = 'table' then
      v_turn := greatest(v_turn, v_last[v_match.home_seat] + 1, v_last[v_match.away_seat] + 1);
    end if;
    while coalesce(v_used[v_turn + 1], 0) >= p_pitches loop
      v_turn := v_turn + 1;
    end loop;
    v_used[v_turn + 1] := coalesce(v_used[v_turn + 1], 0) + 1;
    v_latest := greatest(v_latest, v_turn);
    if v_match.stage = 'table' then
      v_last[v_match.home_seat] := v_turn;
      v_last[v_match.away_seat] := v_turn;
    end if;

    number := v_match.number;
    pitch := v_used[v_turn + 1];
    day := case when p_weekly then v_week else v_turn / p_per_day end;
    turn := case when p_weekly then v_turn else v_turn % p_per_day end;
    return next;
  end loop;
end;
$$;

/* Makes all the matches from the teams' seats. If the teams no longer fit the format, there are none until the next draw. */
create function private.build_tournament(p_id uuid)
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
end;
$$;

-- ---------- the tables, and who goes through ----------

/* Points, goal difference, goals scored, and then the matches between the teams that are level. After that it's up to the
   organiser, and `level` is true until they choose. Everything is worked out from the results each time. */
create function private.tournament_table(p_id uuid)
returns table (team_id uuid, group_no smallint, played integer, won integer, drawn integer, lost integer, goals_for integer, goals_against integer,
  points integer, place integer, level boolean, level_with uuid[])
language sql stable security definer set search_path = ''
as $$
  with sides as (
    select home_id as team_id, away_id as other_id, home_goals as f, away_goals as a from private.tournament_matches
      where tournament_id = p_id and stage = 'table' and home_goals is not null
    union all select away_id, home_id, away_goals, home_goals from private.tournament_matches
      where tournament_id = p_id and stage = 'table' and home_goals is not null
  ), scored as (
    select s.*, case when f > a then 3 when f = a then 1 else 0 end as pts from sides s
  ), totals as (
    select t.id, t.group_no, t.tie_rank, t.tie_with, count(s.team_id)::integer as played, count(*) filter (where s.pts = 3)::integer as won,
      count(*) filter (where s.pts = 1)::integer as drawn, count(*) filter (where s.pts = 0)::integer as lost,
      coalesce(sum(s.f), 0)::integer as f, coalesce(sum(s.a), 0)::integer as a, coalesce(sum(s.pts), 0)::integer as pts
    from private.tournament_teams t left join scored s on s.team_id = t.id
    where t.tournament_id = p_id and t.group_no is not null group by t.id
  ), between_them as (
    select x.id, coalesce(sum(s.pts), 0) as pts, coalesce(sum(s.f - s.a), 0) as diff, coalesce(sum(s.f), 0) as f
    from totals x
    left join totals y on y.group_no = x.group_no and y.id <> x.id and y.pts = x.pts and y.f = x.f and y.a = x.a
    left join scored s on s.team_id = x.id and s.other_id = y.id
    group by x.id
  ), levelled as (
    select x.*, b.pts as b_pts, b.diff as b_diff, b.f as b_f,
      array_agg(x.id) over (partition by x.group_no, x.pts, x.f, x.a, b.pts, b.diff, b.f order by x.id rows between unbounded preceding and unbounded following) as same
    from totals x join between_them b on b.id = x.id
  ), chosen as (
    select l.*, case when l.tie_with = l.same then l.tie_rank end as choice from levelled l
  )
  select id, group_no, played, won, drawn, lost, f, a, pts,
    rank() over (partition by group_no order by pts desc, f - a desc, f desc, b_pts desc, b_diff desc, b_f desc, choice nulls last)::integer,
    cardinality(same) > 1 and choice is null, same
  from chosen;
$$;

/* Whether every match of that group (or of the league) has a result. */
create function private.group_over(p_id uuid, p_group integer)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.tournament_matches where tournament_id = p_id and stage = 'table' and group_no = p_group)
    and not exists (select 1 from private.tournament_matches where tournament_id = p_id and stage = 'table' and group_no = p_group and home_goals is null);
$$;

/* Who's first, second, third and fourth, as far as it's known. */
create function private.tournament_podium(p_id uuid)
returns table (place integer, team_id uuid)
language sql stable security definer set search_path = ''
as $$
  select r.place, r.team_id from private.tournaments t cross join lateral private.tournament_table(t.id) r
    where t.id = p_id and t.format = 'league' and not r.level and private.group_over(p_id, 1)
  union all
  select x.place + case m.stage when 'third' then 2 else 0 end, x.team_id
    from private.tournament_matches m
    cross join lateral (select m.home_goals > m.away_goals or (m.home_goals = m.away_goals and m.home_pens > m.away_pens) as home_won) w
    cross join lateral (values (1, case when w.home_won then m.home_id else m.away_id end), (2, case when w.home_won then m.away_id else m.home_id end)) x (place, team_id)
    where m.tournament_id = p_id and m.stage <> 'table' and m.round = 2 and m.home_goals is not null;
$$;

/* After every change: teams that left lose what they hadn't played, the winners move on, and it's over when everything was
   played. It starts again from the results people wrote. A match that was already played can't get other teams: that refuses the change. */
create function private.advance_tournament(p_id uuid)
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
end;
$$;

-- ---------- what everyone sees ----------

create function private.tournament_state(t private.tournaments)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when t.deleted_at is not null then 'deleted'
    when t.stopped_at is not null then 'stopped'
    when t.cancelled_at is not null then 'cancelled'
    when t.published_at is null then
      case when exists (select 1 from private.tournament_requests where tournament_id = t.id and closed_at is null) then 'asked' else 'draft' end
    when t.finished_at is not null then 'finished'
    when t.ends_at <= private.clock() then 'ended'
    else 'live' end;
$$;

/* The public part. Whoever organises it gets this and more, from private.my_tournament(). Nothing here may say who accepted
   an invite, the invites' links, or anything about money. */
create function private.tournament_facts(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('code', case when t.published_at is not null then t.code end, 'name', t.name, 'venue', t.venue, 'address', t.address, 'starts_on', t.starts_on,
    'format', t.format, 'group_count', t.group_count, 'through', t.through_count, 'state', private.tournament_state(t), 'revision', t.revision,
    'last_day', private.lisbon_day(t.ends_at) - 1, 'prizes', to_jsonb(t.prizes),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'group', x.group_no, 'left', x.withdrawn_at is not null) order by x.group_no, x.seat), '[]')
      from private.tournament_teams x where x.tournament_id = t.id),
    'matches', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'number', m.number, 'stage', m.stage, 'round', m.round, 'group', m.group_no,
          'home', m.home_id, 'away', m.away_id, 'home_from', m.home_from, 'away_from', m.away_from, 'starts_at', m.starts_at, 'pitch', m.pitch,
          'home_goals', m.home_goals, 'away_goals', m.away_goals, 'home_pens', m.home_pens, 'away_pens', m.away_pens, 'no_show', m.no_show, 'version', m.version)
        order by m.starts_at, m.pitch, m.number), '[]')
      from private.tournament_matches m where m.tournament_id = t.id),
    'table', (select coalesce(jsonb_agg(jsonb_build_object('team', r.team_id, 'group', r.group_no, 'played', r.played, 'won', r.won, 'drawn', r.drawn, 'lost', r.lost,
          'goals_for', r.goals_for, 'goals_against', r.goals_against, 'points', r.points, 'place', r.place) order by r.group_no, r.place, x.name), '[]')
      from private.tournament_table(t.id) r join private.tournament_teams x on x.id = r.team_id),
    'podium', (select coalesce(jsonb_object_agg(p.place, p.team_id), '{}') from private.tournament_podium(t.id) p))
  from private.tournaments t where t.id = p_id;
$$;

/* Open to everyone who has the link. p_seen is the revision already on the screen: if it's still that one, the answer is short. */
create function private.tournament_page(p_code text, p_seen integer)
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
  return case when t.revision = p_seen then jsonb_build_object('same', true) else private.tournament_facts(t.id) end;
end;
$$;

/* A team's invite, open to whoever has the link. Until it's published there's nothing about the tournament besides this. */
create function private.tournament_invite(p_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('tournament', t.name, 'venue', t.venue, 'address', t.address, 'starts_on', t.starts_on, 'organiser', t.organiser_name, 'team', x.name,
    'accepted', x.accepted_at is not null, 'state', case when x.withdrawn_at is not null then 'left' else private.tournament_state(t) end,
    'code', case when t.published_at is not null and t.stopped_at is null then t.code end)
  from private.tournament_teams x join private.tournaments t on t.id = x.tournament_id
  where x.code = upper(btrim(p_code)) and t.deleted_at is null;
$$;

/* One tap and a name. Saying yes again changes nothing. */
create function private.accept_tournament_invite(p_code text, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_team private.tournament_teams;
  v_name text := regexp_replace(btrim(p_name), '\s+', ' ', 'g');
begin
  select * into v_team from private.tournament_teams where code = upper(btrim(p_code)) for update;
  if v_team.id is null or not exists (select 1 from private.tournaments where id = v_team.tournament_id and deleted_at is null) then
    raise exception 'tournament_invite_not_found' using errcode = 'P0001';
  end if;
  if v_team.accepted_at is not null then
    return;
  end if;
  if v_team.withdrawn_at is not null or not exists (select 1 from private.tournaments t where t.id = v_team.tournament_id and private.tournament_state(t) in ('draft', 'asked', 'live')) then
    raise exception 'tournament_closed' using errcode = 'P0001';
  end if;
  if length(v_name) not between 2 and 40 or v_name is null then
    raise exception 'bad_name' using errcode = '23514';
  end if;
  update private.tournament_teams set accepted_at = private.clock(), accepted_by = v_name,
      -- Someone may be logged in and not have a profile yet.
      user_id = (select id from public.profiles where id = (select auth.uid()))
    where id = v_team.id;
end;
$$;

/* Whoever accepted keeps the tournament in their account, after logging in. The first one who does it. */
create function private.claim_tournament_team(p_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_name text := (select left(display_name, 40) from public.profiles where id = v_user);
  v_team private.tournament_teams;
begin
  if v_name is null then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  perform private.accept_tournament_invite(p_code, v_name);
  select * into v_team from private.tournament_teams where code = upper(btrim(p_code)) for update;
  if v_team.user_id is distinct from v_user and v_team.user_id is not null then
    raise exception 'tournament_invite_taken' using errcode = 'P0001';
  end if;
  update private.tournament_teams set user_id = v_user where id = v_team.id;
end;
$$;

-- ---------- organising one ----------

/* 12 of 32 letters and digits, from the bytes of a UUID that are fully random. */
create function private.new_tournament_code()
returns text
language sql volatile set search_path = ''
as $$
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(u.b, i) & 31) + 1, 1), '')
  from (select uuid_send(gen_random_uuid()) as b) u, unnest(array[0, 1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13]) as i;
$$;

/* Locks a tournament for a change by whoever organises it. Every change also gives it a new revision, for the open pages. */
create function private.lock_tournament(p_id uuid)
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
  if t.id is null or t.organiser_id is distinct from private.require_user() then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  if t.cancelled_at is not null or t.stopped_at is not null or t.ends_at <= private.clock() then
    raise exception 'tournament_closed' using errcode = 'P0001';
  end if;
  update private.tournaments set revision = revision + 1 where id = p_id returning * into t;
  return t;
end;
$$;

/* The same, for a change that's only possible until the first result. */
create function private.lock_tournament_to_draw(p_id uuid)
returns private.tournaments
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
begin
  if exists (select 1 from private.tournament_matches where tournament_id = p_id and home_goals is not null) then
    raise exception 'tournament_started' using errcode = 'P0001';
  end if;
  return t;
end;
$$;

/* How many teams it can have: what was paid for, or asked for. Before that, as many as there can be. */
create function private.tournament_places(t private.tournaments)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(case when t.published_at is null then (select places from private.tournament_requests where tournament_id = t.id and closed_at is null) else t.places end, 32)::integer;
$$;

create function private.create_tournament(p_name text, p_venue text, p_address text, p_starts_on date, p_format text, p_adult boolean)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_profile public.profiles;
  v_id uuid;
begin
  -- One at a time for each person, so the limits hold.
  select * into v_profile from public.profiles where id = v_user for no key update;
  if v_profile.id is null then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  if p_adult is distinct from true and not exists (select 1 from private.tournaments where organiser_id = v_user) then
    raise exception 'adults_only' using errcode = 'P0001';
  end if;
  if p_starts_on is null or p_starts_on not between private.lisbon_day(v_now) and private.lisbon_day(v_now) + 366 then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  if (select count(*) from private.tournaments where organiser_id = v_user and published_at is null and deleted_at is null) >= 3
    or (select count(*) from private.tournaments where organiser_id = v_user and created_at > v_now - interval '24 hours') >= 10 then
    raise exception 'too_many_tournaments' using errcode = 'P0001';
  end if;
  insert into private.tournaments (code, organiser_id, organiser_name, name, venue, address, starts_on, format, adult_at, created_at)
    values (private.new_tournament_code(), v_user, v_profile.display_name, btrim(p_name), btrim(p_venue), coalesce(btrim(p_address), ''), p_starts_on, p_format, v_now, v_now)
    returning id into v_id;
  return v_id;
end;
$$;

/* The first day also moves the matches, so that has to come before the first result. */
create function private.update_tournament(p_id uuid, p_name text, p_venue text, p_address text, p_starts_on date)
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
  end if;
end;
$$;

/* How it's played, and when. The first time, and with p_shuffle, the teams are drawn. Otherwise they keep their places. */
create function private.plan_tournament(p_id uuid, p_format text, p_legs integer, p_groups integer, p_through integer, p_third boolean, p_starts_on date,
  p_first_time time, p_last_time time, p_weekly boolean, p_pitches integer, p_minutes integer, p_gap integer, p_shuffle boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_to_draw(p_id);
  v_teams integer := (select count(*) from private.tournament_teams where tournament_id = p_id);
begin
  if p_starts_on is null or (p_starts_on <> t.starts_on and p_starts_on not between private.lisbon_today() and private.lisbon_today() + 366) then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  if not coalesce(private.tournament_fits(p_format, v_teams, p_groups, p_through), false) then
    raise exception 'teams_dont_fit' using errcode = 'P0001';
  end if;
  update private.tournaments set format = p_format, legs = p_legs, group_count = p_groups, through_count = p_through, third_place = p_third, starts_on = p_starts_on,
      first_time = p_first_time, last_time = greatest(p_first_time, p_last_time), weekly = p_weekly, pitches = p_pitches, match_minutes = p_minutes, gap_minutes = p_gap
    where id = p_id;
  if p_shuffle or t.drawn_at is null then
    update private.tournament_teams x set seat = o.seat
      from (select id, row_number() over (order by random()) as seat from private.tournament_teams where tournament_id = p_id) o where x.id = o.id;
  end if;
  perform private.build_tournament(p_id);
end;
$$;

/* Two teams take each other's place in the draw. The times stay. */
create function private.swap_tournament_teams(p_id uuid, p_first uuid, p_second uuid)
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
end;
$$;

create function private.move_tournament_match(p_match_id uuid, p_date date, p_time time, p_pitch integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament((select tournament_id from private.tournament_matches where id = p_match_id));
  v_at timestamptz := private.lisbon_time(p_date, p_time);
begin
  -- The matches may have been made again while this waited for its turn.
  if not exists (select 1 from private.tournament_matches where id = p_match_id) then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  if v_at is null or p_date < t.starts_on then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  if v_at >= coalesce(t.ends_at, private.lisbon_time((t.starts_on + interval '6 months')::date + 1, '00:00')) then
    raise exception 'tournament_too_long' using errcode = 'P0001';
  end if;
  update private.tournament_matches set starts_at = v_at, pitch = p_pitch where id = p_match_id;
end;
$$;

create function private.set_tournament_prizes(p_id uuid, p_prizes text[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
  v_prizes text[] := (select coalesce(array_agg(btrim(coalesce(x.prize, '')) order by x.i), '{}') from unnest(p_prizes) with ordinality x (prize, i));
begin
  if exists (select 1 from unnest(v_prizes) prize where length(prize) > 80) then
    raise exception 'too_long' using errcode = '23514';
  end if;
  while cardinality(v_prizes) > 0 and v_prizes[cardinality(v_prizes)] = '' loop
    v_prizes := v_prizes[1 : cardinality(v_prizes) - 1];
  end loop;
  update private.tournaments set prizes = v_prizes where id = p_id;
end;
$$;

-- ---------- the teams ----------

create function private.add_tournament_teams(p_id uuid, p_names text[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_to_draw(p_id);
  v_names text[] := (select coalesce(array_agg(x.name order by x.i), '{}')
    from (select regexp_replace(btrim(n.name), '\s+', ' ', 'g') as name, n.i from unnest(p_names) with ordinality n (name, i)) x where x.name <> '');
  v_teams integer := (select count(*) from private.tournament_teams where tournament_id = p_id);
begin
  if v_teams + cardinality(v_names) > private.tournament_places(t) then
    raise exception 'tournament_full' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v_names) n group by lower(n) having count(*) > 1)
    or exists (select 1 from private.tournament_teams where tournament_id = p_id and lower(name) in (select lower(n) from unnest(v_names) n)) then
    raise exception 'team_name_taken' using errcode = 'P0001';
  end if;
  insert into private.tournament_teams (tournament_id, name, code, seat, created_at)
    select p_id, x.name, private.new_tournament_code(), v_teams + x.i, private.clock() from unnest(v_names) with ordinality x (name, i);
  if t.drawn_at is not null and cardinality(v_names) > 0 then
    perform private.build_tournament(p_id);
  end if;
end;
$$;

/* The tournament of one of the teams, locked. */
create function private.lock_tournament_of(p_team_id uuid, p_to_draw boolean default false)
returns private.tournaments
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := (select tournament_id from private.tournament_teams where id = p_team_id);
  t private.tournaments;
begin
  t := case when p_to_draw then private.lock_tournament_to_draw(v_id) else private.lock_tournament(v_id) end;
  if not exists (select 1 from private.tournament_teams where id = p_team_id) then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  return t;
end;
$$;

create function private.rename_tournament_team(p_team_id uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id);
  v_name text := regexp_replace(btrim(p_name), '\s+', ' ', 'g');
begin
  if exists (select 1 from private.tournament_teams where tournament_id = t.id and id <> p_team_id and lower(name) = lower(v_name)) then
    raise exception 'team_name_taken' using errcode = 'P0001';
  end if;
  update private.tournament_teams set name = v_name where id = p_team_id;
end;
$$;

/* Before the first result. After that, a team can only leave: private.withdraw_tournament_team(). */
create function private.remove_tournament_team(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id, true);
begin
  delete from private.tournament_teams where id = p_team_id;
  update private.tournament_teams x set seat = o.seat
    from (select id, row_number() over (order by seat) as seat from private.tournament_teams where tournament_id = t.id) o where x.id = o.id and x.seat <> o.seat;
  if t.drawn_at is not null then
    perform private.build_tournament(t.id);
  end if;
end;
$$;

create function private.confirm_tournament_team(p_team_id uuid, p_confirmed boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id);
begin
  update private.tournament_teams set confirmed = p_confirmed where id = p_team_id;
end;
$$;

/* A new link. The old one stops working, and whoever had accepted with it no longer counts. */
create function private.renew_tournament_invite(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id);
begin
  update private.tournament_teams set code = private.new_tournament_code(), accepted_at = null, accepted_by = null, user_id = null, team_id = null where id = p_team_id;
end;
$$;

/* A team leaves after the first result, and loses 3–0 what it hadn't played. It can be undone. */
create function private.withdraw_tournament_team(p_team_id uuid, p_left boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament_of(p_team_id);
begin
  if t.published_at is null then
    raise exception 'tournament_not_published' using errcode = 'P0001';
  end if;
  update private.tournament_teams set withdrawn_at = case when p_left then coalesce(withdrawn_at, private.clock()) end where id = p_team_id;
  perform private.advance_tournament(t.id);
end;
$$;

-- ---------- the results ----------

/* A tournament's match, locked for a result. p_version is what was on the screen. */
create function private.lock_tournament_match(p_match_id uuid, p_version integer)
returns private.tournament_matches
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament((select tournament_id from private.tournament_matches where id = p_match_id));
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

/* In the knockout, a draw needs the penalties too. p_no_show is the team that didn't turn up: it loses 3–0. */
create function private.save_tournament_result(p_match_id uuid, p_home integer, p_away integer, p_home_pens integer, p_away_pens integer, p_no_show text, p_version integer)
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
  perform private.advance_tournament(m.tournament_id);
end;
$$;

create function private.clear_tournament_result(p_match_id uuid, p_version integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  m private.tournament_matches := private.lock_tournament_match(p_match_id, p_version);
begin
  update private.tournament_matches set home_goals = null, away_goals = null, home_pens = null, away_pens = null, no_show = null, auto = false,
      version = version + 1, written_at = null, written_by = null
    where id = m.id;
  perform private.advance_tournament(m.tournament_id);
end;
$$;

/* The order the organiser gives to teams that are level in everything. */
create function private.order_level_teams(p_id uuid, p_team_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  t private.tournaments := private.lock_tournament(p_id);
  v_same uuid[] := (select level_with from private.tournament_table(p_id) where team_id = p_team_ids[1]);
begin
  if v_same is null or cardinality(v_same) < 2 or v_same is distinct from (select array_agg(x order by x) from unnest(p_team_ids) x) then
    raise exception 'tournament_changed' using errcode = 'P0001';
  end if;
  update private.tournament_teams set tie_rank = array_position(p_team_ids, id), tie_with = v_same where id = any (p_team_ids);
  perform private.advance_tournament(p_id);
end;
$$;

-- ---------- publishing ----------

/* A tournament is paid for 6 months from the day it's published, so nothing can be left for after that. */
create function private.check_tournament_ends(p_id uuid, p_ends_at timestamptz)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (select 1 from private.tournament_matches where tournament_id = p_id and starts_at >= p_ends_at)
    or exists (select 1 from private.tournaments where id = p_id and private.lisbon_time(starts_on, '00:00') >= p_ends_at) then
    raise exception 'tournament_too_long' using errcode = 'P0001';
  end if;
end;
$$;

create function private.six_months_from(p_at timestamptz)
returns timestamptz
language sql stable set search_path = ''
as $$ select private.lisbon_time((private.lisbon_day(p_at) + interval '6 months')::date + 1, '00:00') $$;

/* Asks the Gestores to publish it or, once it's published, for more teams. p_teams is how many it's for. */
create function private.request_tournament(p_id uuid, p_teams integer, p_consent boolean)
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
  elsif exists (select 1 from private.tournament_matches where tournament_id = p_id and home_goals is not null) then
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

/* It's off, and the page says so. It can be on again. Before publishing, there's nothing to cancel: it can be deleted. */
create function private.cancel_tournament(p_id uuid, p_cancelled boolean)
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
  update private.tournaments set cancelled_at = case when p_cancelled then coalesce(cancelled_at, private.clock()) end, revision = revision + 1 where id = p_id;
  if p_cancelled then
    update private.tournament_requests set closed_at = private.clock(), outcome = 'withdrawn' where tournament_id = p_id and closed_at is null;
  end if;
end;
$$;

/* Only before it's published. What's left is for the Gestores' record: nothing about who had accepted. */
create function private.delete_tournament(p_id uuid)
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
  update private.tournament_requests set closed_at = private.clock(), outcome = 'withdrawn' where tournament_id = p_id and closed_at is null;
end;
$$;

-- ---------- what the organiser sees ----------

create function private.open_tournament_request(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'places', r.places, 'cents', r.cents, 'created_at', r.created_at)
  from private.tournament_requests r where r.tournament_id = p_id and r.closed_at is null;
$$;

/* The ones I organise, and the ones my team is in. */
create function private.my_tournaments()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(x.item order by x.done, x.starts_on, x.created_at), '[]') from (
    select jsonb_build_object('id', t.id, 'code', case when t.published_at is not null and t.stopped_at is null then t.code end, 'name', t.name, 'venue', t.venue, 'starts_on', t.starts_on,
        'state', s.state, 'mine', t.organiser_id is not distinct from private.require_user(),
        'teams', (select count(*) from private.tournament_teams where tournament_id = t.id),
        'team', (select name from private.tournament_teams where tournament_id = t.id and user_id = private.require_user() order by accepted_at limit 1)) as item,
      s.state in ('finished', 'ended', 'cancelled', 'stopped') as done, t.starts_on, t.created_at
    from private.tournaments t cross join lateral (select private.tournament_state(t) as state) s
    where t.deleted_at is null and (t.organiser_id = private.require_user()
      or exists (select 1 from private.tournament_teams where tournament_id = t.id and user_id = private.require_user()))) x;
$$;

create function private.my_tournament(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  t private.tournaments;
begin
  select * into t from private.tournaments where id = p_id and deleted_at is null;
  if t.id is null or t.organiser_id is distinct from private.require_user() then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  return private.tournament_facts(p_id) || jsonb_build_object('id', t.id, 'legs', t.legs, 'third_place', t.third_place, 'first_time', to_char(t.first_time, 'HH24:MI'), 'last_time', to_char(t.last_time, 'HH24:MI'),
    'weekly', t.weekly, 'pitches', t.pitches, 'match_minutes', t.match_minutes, 'gap_minutes', t.gap_minutes, 'drawn', t.drawn_at is not null,
    'places', private.tournament_places(t), 'request', private.open_tournament_request(t.id),
    'invites', (select coalesce(jsonb_object_agg(x.id, jsonb_build_object('code', x.code, 'accepted_by', x.accepted_by, 'confirmed', x.confirmed)), '{}')
      from private.tournament_teams x where x.tournament_id = p_id),
    -- Teams that nothing separates, where it matters: who goes through, or the first places of a league.
    'level', (select coalesce(jsonb_agg(to_jsonb(g.level_with) order by g.group_no, g.place), '[]') from (
      select distinct r.group_no, r.place, r.level_with from private.tournament_table(p_id) r
      where r.level and t.format <> 'knockout' and private.group_over(p_id, r.group_no)
        and r.place <= case t.format when 'groups' then t.through_count else greatest(3, cardinality(t.prizes)) end) g));
end;
$$;

-- ---------- the Gestores ----------

create function private.write_tournament_log(p_id uuid, p_manager uuid, p_action text, p_tournament_id uuid, p_places integer, p_cents integer, p_note text)
returns void
language sql security definer set search_path = ''
as $$
  insert into private.manager_log (id, at, manager_id, manager_name, action, tournament_id, tournament_name, places, cents, note)
    select p_id, private.clock(), p.id, p.display_name, p_action, t.id, t.name, p_places, p_cents, nullif(left(btrim(p_note), 200), '')
    from public.profiles p cross join private.tournaments t where p.id = p_manager and t.id = p_tournament_id;
$$;

create function private.log_entry(l private.manager_log)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', l.id, 'at', l.at, 'manager', l.manager_name, 'action', l.action, 'team_id', l.team_id, 'team', l.team_name,
    'months', l.months, 'packs', l.packs, 'cents', l.cents, 'note', l.note, 'person', l.person_name,
    'tournament_id', l.tournament_id, 'tournament', l.tournament_name, 'places', l.places);
$$;

create or replace function private.manager_log(p_team_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return (select coalesce(jsonb_agg(private.log_entry(l) order by l.at desc), '[]')
    from (select * from private.manager_log x where p_team_id is null or x.team_id = p_team_id order by x.at desc limit 100) l);
end;
$$;

/* One line of the record. Which teams paid the organiser isn't here: that's between them. */
create function private.tournament_record(t private.tournaments)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'venue', t.venue, 'starts_on', t.starts_on, 'format', t.format, 'state', private.tournament_state(t),
    'organiser', coalesce((select display_name from public.profiles where id = t.organiser_id), t.organiser_name), 'email', (select email from auth.users where id = t.organiser_id),
    'created_at', t.created_at, 'published_at', t.published_at, 'last_day', private.lisbon_day(t.ends_at) - 1, 'finished_at', t.finished_at, 'deleted_at', t.deleted_at,
    'teams', (select count(*) from private.tournament_teams where tournament_id = t.id), 'places', t.places,
    'winner', (select x.name from private.tournament_podium(t.id) p join private.tournament_teams x on x.id = p.team_id where p.place = 1 and t.finished_at is not null),
    'cents', (select coalesce(sum(amount_cents - coalesce(refunded_cents, 0)), 0) from private.tournament_payments where tournament_id = t.id),
    'request', private.open_tournament_request(t.id));
$$;

create function private.manager_tournaments()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return (select coalesce(jsonb_agg(private.tournament_record(t) order by t.created_at desc), '[]') from private.tournaments t);
end;
$$;

create function private.manager_tournament(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  t private.tournaments;
begin
  perform private.require_manager();
  select * into t from private.tournaments where id = p_id;
  if t.id is null then
    raise exception 'tournament_not_found' using errcode = 'P0001';
  end if;
  return private.tournament_record(t) || jsonb_build_object('address', t.address, 'code', case when t.published_at is not null and t.stopped_at is null then t.code end,
    'team_names', (select coalesce(jsonb_agg(name order by lower(name)), '[]') from private.tournament_teams where tournament_id = t.id),
    'played', (select count(*) from private.tournament_matches where tournament_id = t.id and home_goals is not null),
    'matches', (select count(*) from private.tournament_matches where tournament_id = t.id),
    'last_match', (select max(starts_at) from private.tournament_matches where tournament_id = t.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'payer', payer_name, 'places', places, 'cents', amount_cents, 'paid_at', paid_at,
      'refunded_at', refunded_at, 'refunded_cents', refunded_cents) order by paid_at desc), '[]') from private.tournament_payments where tournament_id = t.id),
    'log', (select coalesce(jsonb_agg(private.log_entry(l) order by l.at desc), '[]') from private.manager_log l where l.tournament_id = t.id));
end;
$$;

/* Publishes it for 6 months, or adds places to one that's already published. p_id is made by the app: sent twice, it only
   counts once. One that was taken off the air comes back, with 6 new months, because it was paid again. */
create function private.activate_tournament(p_id uuid, p_tournament_id uuid, p_teams integer, p_cents integer, p_note text, p_request_id uuid)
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

create function private.dismiss_tournament_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_request private.tournament_requests;
begin
  update private.tournament_requests set closed_at = private.clock(), outcome = 'dismissed' where id = p_request_id and closed_at is null returning * into v_request;
  if v_request.id is null then
    raise exception 'request_closed' using errcode = 'P0001';
  end if;
  perform private.write_tournament_log(gen_random_uuid(), v_manager, 'tournament_dismissed', v_request.tournament_id, v_request.places, null, null);
end;
$$;

/* Writes down that the money went back. It doesn't take the tournament off the air. */
create function private.refund_tournament(p_payment_id uuid, p_cents integer, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_payment private.tournament_payments;
begin
  select * into v_payment from private.tournament_payments where id = p_payment_id for update;
  if v_payment.id is null then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;
  if v_payment.refunded_at is not null then
    raise exception 'payment_refunded' using errcode = 'P0001';
  end if;
  if p_cents is null or p_cents not between least(1, v_payment.amount_cents) and v_payment.amount_cents then
    raise exception 'bad_plan' using errcode = '23514';
  end if;
  update private.tournament_payments set refunded_at = private.clock(), refunded_cents = p_cents where id = p_payment_id;
  perform private.write_tournament_log(gen_random_uuid(), v_manager, 'tournament_refunded', v_payment.tournament_id, v_payment.places, p_cents, p_note);
end;
$$;

/* Off the air: the page is gone and nothing can be written, but nothing is lost. */
create function private.stop_tournament(p_tournament_id uuid, p_stopped boolean, p_note text)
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
end;
$$;

/* As in M9, with the tournaments. Their money is apart from the plans'. */
create or replace function private.manager_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_week date := date_trunc('week', v_now at time zone 'Europe/Lisbon')::date;
  v_result jsonb;
begin
  perform private.require_manager();

  with happened (what, at, n) as (
    select 'teams', created_at, 1 from public.teams
    union all select 'people', created_at, 1 from public.profiles
    union all select 'games', starts_at, 1 from public.events where status = 'scheduled'
    union all select 'answers', answered_at, 1 from public.rsvps where status is not null
    union all select 'polls', created_at, 1 from public.polls
    union all select 'pitches', created_at, 1 from public.expenses where event_id is not null
    union all select 'invites', created_at, 1 from public.player_invites
    union all select case when outcome in ('push', 'email') then 'sent' else 'failed' end, done_at, 1 from private.notification_queue where outcome in ('push', 'email', 'failed', 'expired')
    union all select case when p.by_hand then 'by_hand' else 'stripe' end, p.paid_at, p.amount_cents from private.plan_payments p
      where not exists (select 1 from private.team_billing x where x.team_id = p.team_id and x.testing)
    union all select 'refunded', p.refunded_at, p.refunded_cents from private.plan_payments p
      where not exists (select 1 from private.team_billing x where x.team_id = p.team_id and x.testing)
    union all select 'tournaments', created_at, 1 from private.tournaments
    union all select 'published', published_at, 1 from private.tournaments
    union all select 'finished', finished_at, 1 from private.tournaments
    union all select 'tournament_money', paid_at, amount_cents from private.tournament_payments
    union all select 'tournament_refunded', refunded_at, refunded_cents from private.tournament_payments
  ), counted as (
    -- A game counts once it has started.
    select what, date_trunc('week', at at time zone 'Europe/Lisbon')::date as week, n, at from happened where at <= v_now
  ), totals as (
    select what, sum(n) as total, coalesce(sum(n) filter (where at > v_now - interval '7 days'), 0) as week, coalesce(sum(n) filter (where at > v_now - interval '30 days'), 0) as month
    from counted group by what
  ), weeks as (
    select w::date as week, coalesce((select jsonb_object_agg(c.what, c.n) from (select what, sum(n) as n from counted where week = w::date group by what) c), '{}') as counts
    from generate_series(v_week - 77, v_week, interval '7 days') w
  )
  select jsonb_build_object(
      'totals', coalesce((select jsonb_object_agg(what, jsonb_build_object('total', total, 'week', week, 'month', month)) from totals), '{}'),
      'weeks', (select jsonb_agg(jsonb_build_object('week', week, 'counts', counts) order by week) from weeks))
    into v_result;

  return v_result || jsonb_build_object(
    'launched', (select coalesce(launch_at <= v_now, false) from private.billing),
    'launch_day', (select private.lisbon_day(launch_at) from private.billing),
    'online', (select online_payments from private.billing),
    'plans', (select jsonb_build_object(
        'free', count(*) filter (where p.free),
        'trial', count(*) filter (where p.enforced and not p.paused and p.on_trial),
        'paid', count(*) filter (where p.enforced and not p.paused and not p.on_trial),
        'paused', count(*) filter (where p.paused))
      from public.teams t cross join lateral private.plan_of(t.id) p),
    'active_teams', (select count(*) from public.teams t
      where exists (select 1 from public.events e where e.team_id = t.id and e.status = 'scheduled' and e.starts_at between v_now - interval '30 days' and v_now)
        or exists (select 1 from public.rsvps r where r.team_id = t.id and r.status is not null and r.answered_at > v_now - interval '30 days')),
    -- Opening the app renews the login. Logging out deletes that record, so the last login counts too.
    'active_people', (select jsonb_build_object('week', count(*) filter (where s.at > v_now - interval '7 days'), 'month', count(*) filter (where s.at > v_now - interval '30 days'))
      from public.profiles p join auth.users u on u.id = p.id
      cross join lateral (select greatest(u.last_sign_in_at, max(x.created_at), max(x.refreshed_at at time zone 'UTC')) as at from auth.sessions x where x.user_id = u.id) s),
    'phones', (select jsonb_build_object('devices', count(*), 'people', count(distinct user_id)) from private.push_subscriptions where gone_at is null));
end;
$$;

-- ---------- alerts ----------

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
    'tournament_requested', 'tournament_published'));

/* A request may have been settled, and a tournament taken off the air, while the alert waited for the morning. */
create function private.tournament_alert_holds(p_alert public.notifications)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_alert.type
    when 'tournament_requested' then exists (
      select 1 from private.tournament_requests r join private.managers m on m.user_id = p_alert.user_id
      where r.id = (p_alert.payload ->> 'request')::uuid and r.closed_at is null)
    else exists (
      select 1 from private.tournaments t
      where t.id = (p_alert.payload ->> 'tournament_id')::uuid and t.organiser_id = p_alert.user_id and t.published_at is not null and t.stopped_at is null)
  end;
$$;

create function private.read_tournament_notifications(p_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = private.require_user() and read_at is null and type like 'tournament_%' and payload ->> 'tournament_id' = p_id::text;
$$;

/* As before, and the tournaments' alerts have to be true still. Like the plan's, they also go by email. */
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

  with ready as (
    select n.id, n.type, n.event_id, n.poll_id, n.expense_id, n.payload, n.created_at, d.devices,
      greatest(60, least(259200, extract(epoch from q.expires_at - v_now)))::integer as ttl,
      case when n.type like 'plan_%' or n.type like 'tournament_%' then u.email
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

-- Open to everyone, with or without an account.
create function public.tournament_page(p_code text, p_seen integer default null) returns jsonb
  language sql stable set search_path = '' as $$ select private.tournament_page(p_code, p_seen) $$;
create function public.tournament_invite(p_code text) returns jsonb
  language sql stable set search_path = '' as $$ select private.tournament_invite(p_code) $$;
create function public.accept_tournament_invite(p_code text, p_name text) returns void
  language sql set search_path = '' as $$ select private.accept_tournament_invite(p_code, p_name) $$;

create function public.claim_tournament_team(p_code text) returns void
  language sql set search_path = '' as $$ select private.claim_tournament_team(p_code) $$;
create function public.my_tournaments() returns jsonb
  language sql stable set search_path = '' as $$ select private.my_tournaments() $$;
create function public.my_tournament(p_id uuid) returns jsonb
  language sql stable set search_path = '' as $$ select private.my_tournament(p_id) $$;
create function public.create_tournament(p_name text, p_venue text, p_address text, p_starts_on date, p_format text, p_adult boolean) returns uuid
  language sql set search_path = '' as $$ select private.create_tournament(p_name, p_venue, p_address, p_starts_on, p_format, p_adult) $$;
create function public.update_tournament(p_id uuid, p_name text, p_venue text, p_address text, p_starts_on date) returns void
  language sql set search_path = '' as $$ select private.update_tournament(p_id, p_name, p_venue, p_address, p_starts_on) $$;
create function public.plan_tournament(p_id uuid, p_format text, p_legs integer, p_groups integer, p_through integer, p_third boolean, p_starts_on date,
  p_first_time time, p_last_time time, p_weekly boolean, p_pitches integer, p_minutes integer, p_gap integer, p_shuffle boolean) returns void
  language sql set search_path = ''
  as $$ select private.plan_tournament(p_id, p_format, p_legs, p_groups, p_through, p_third, p_starts_on, p_first_time, p_last_time, p_weekly, p_pitches, p_minutes, p_gap, p_shuffle) $$;
create function public.swap_tournament_teams(p_id uuid, p_first uuid, p_second uuid) returns void
  language sql set search_path = '' as $$ select private.swap_tournament_teams(p_id, p_first, p_second) $$;
create function public.move_tournament_match(p_match_id uuid, p_date date, p_time time, p_pitch integer) returns void
  language sql set search_path = '' as $$ select private.move_tournament_match(p_match_id, p_date, p_time, p_pitch) $$;
create function public.set_tournament_prizes(p_id uuid, p_prizes text[]) returns void
  language sql set search_path = '' as $$ select private.set_tournament_prizes(p_id, p_prizes) $$;
create function public.add_tournament_teams(p_id uuid, p_names text[]) returns void
  language sql set search_path = '' as $$ select private.add_tournament_teams(p_id, p_names) $$;
create function public.rename_tournament_team(p_team_id uuid, p_name text) returns void
  language sql set search_path = '' as $$ select private.rename_tournament_team(p_team_id, p_name) $$;
create function public.remove_tournament_team(p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.remove_tournament_team(p_team_id) $$;
create function public.confirm_tournament_team(p_team_id uuid, p_confirmed boolean) returns void
  language sql set search_path = '' as $$ select private.confirm_tournament_team(p_team_id, p_confirmed) $$;
create function public.renew_tournament_invite(p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.renew_tournament_invite(p_team_id) $$;
create function public.withdraw_tournament_team(p_team_id uuid, p_left boolean) returns void
  language sql set search_path = '' as $$ select private.withdraw_tournament_team(p_team_id, p_left) $$;
create function public.save_tournament_result(p_match_id uuid, p_home integer, p_away integer, p_version integer, p_home_pens integer default null, p_away_pens integer default null, p_no_show text default null) returns void
  language sql set search_path = '' as $$ select private.save_tournament_result(p_match_id, p_home, p_away, p_home_pens, p_away_pens, p_no_show, p_version) $$;
create function public.clear_tournament_result(p_match_id uuid, p_version integer) returns void
  language sql set search_path = '' as $$ select private.clear_tournament_result(p_match_id, p_version) $$;
create function public.order_level_teams(p_id uuid, p_team_ids uuid[]) returns void
  language sql set search_path = '' as $$ select private.order_level_teams(p_id, p_team_ids) $$;
create function public.request_tournament(p_id uuid, p_teams integer, p_consent boolean) returns void
  language sql set search_path = '' as $$ select private.request_tournament(p_id, p_teams, p_consent) $$;
create function public.cancel_tournament(p_id uuid, p_cancelled boolean) returns void
  language sql set search_path = '' as $$ select private.cancel_tournament(p_id, p_cancelled) $$;
create function public.delete_tournament(p_id uuid) returns void
  language sql set search_path = '' as $$ select private.delete_tournament(p_id) $$;
create function public.read_tournament_notifications(p_id uuid) returns void
  language sql set search_path = '' as $$ select private.read_tournament_notifications(p_id) $$;

-- Only for Gestores. Each one checks that by itself.
create function public.manager_tournaments() returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_tournaments() $$;
create function public.manager_tournament(p_id uuid) returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_tournament(p_id) $$;
create function public.activate_tournament(p_id uuid, p_tournament_id uuid, p_teams integer, p_cents integer, p_note text, p_request_id uuid default null) returns text
  language sql set search_path = '' as $$ select private.activate_tournament(p_id, p_tournament_id, p_teams, p_cents, p_note, p_request_id) $$;
create function public.dismiss_tournament_request(p_request_id uuid) returns void
  language sql set search_path = '' as $$ select private.dismiss_tournament_request(p_request_id) $$;
create function public.refund_tournament(p_payment_id uuid, p_cents integer, p_note text) returns void
  language sql set search_path = '' as $$ select private.refund_tournament(p_payment_id, p_cents, p_note) $$;
create function public.stop_tournament(p_tournament_id uuid, p_stopped boolean, p_note text) returns void
  language sql set search_path = '' as $$ select private.stop_tournament(p_tournament_id, p_stopped, p_note) $$;

-- ---------- grants ----------

revoke all on private.tournaments, private.tournament_teams, private.tournament_matches, private.tournament_payments, private.tournament_requests
  from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;

-- The only three things a logged-out visitor can do in this database. EVERY LATER MIGRATION that repeats the two lines
-- above has to repeat this grant too, or the tournaments' public pages stop working. The tests check that it's exactly these.
grant usage on schema private to anon;
grant execute on function
  private.tournament_page(text, integer), private.tournament_invite(text), private.accept_tournament_invite(text, text),
  public.tournament_page(text, integer), public.tournament_invite(text), public.accept_tournament_invite(text, text)
  to anon, authenticated;

grant execute on function
  private.claim_tournament_team(text),
  private.my_tournaments(),
  private.my_tournament(uuid),
  private.create_tournament(text, text, text, date, text, boolean),
  private.update_tournament(uuid, text, text, text, date),
  private.plan_tournament(uuid, text, integer, integer, integer, boolean, date, time, time, boolean, integer, integer, integer, boolean),
  private.swap_tournament_teams(uuid, uuid, uuid),
  private.move_tournament_match(uuid, date, time, integer),
  private.set_tournament_prizes(uuid, text[]),
  private.add_tournament_teams(uuid, text[]),
  private.rename_tournament_team(uuid, text),
  private.remove_tournament_team(uuid),
  private.confirm_tournament_team(uuid, boolean),
  private.renew_tournament_invite(uuid),
  private.withdraw_tournament_team(uuid, boolean),
  private.save_tournament_result(uuid, integer, integer, integer, integer, text, integer),
  private.clear_tournament_result(uuid, integer),
  private.order_level_teams(uuid, uuid[]),
  private.request_tournament(uuid, integer, boolean),
  private.cancel_tournament(uuid, boolean),
  private.delete_tournament(uuid),
  private.read_tournament_notifications(uuid),
  private.manager_tournaments(),
  private.manager_tournament(uuid),
  private.activate_tournament(uuid, uuid, integer, integer, text, uuid),
  private.dismiss_tournament_request(uuid),
  private.refund_tournament(uuid, integer, text),
  private.stop_tournament(uuid, boolean, text),
  public.claim_tournament_team(text),
  public.my_tournaments(),
  public.my_tournament(uuid),
  public.create_tournament(text, text, text, date, text, boolean),
  public.update_tournament(uuid, text, text, text, date),
  public.plan_tournament(uuid, text, integer, integer, integer, boolean, date, time, time, boolean, integer, integer, integer, boolean),
  public.swap_tournament_teams(uuid, uuid, uuid),
  public.move_tournament_match(uuid, date, time, integer),
  public.set_tournament_prizes(uuid, text[]),
  public.add_tournament_teams(uuid, text[]),
  public.rename_tournament_team(uuid, text),
  public.remove_tournament_team(uuid),
  public.confirm_tournament_team(uuid, boolean),
  public.renew_tournament_invite(uuid),
  public.withdraw_tournament_team(uuid, boolean),
  public.save_tournament_result(uuid, integer, integer, integer, integer, integer, text),
  public.clear_tournament_result(uuid, integer),
  public.order_level_teams(uuid, uuid[]),
  public.request_tournament(uuid, integer, boolean),
  public.cancel_tournament(uuid, boolean),
  public.delete_tournament(uuid),
  public.read_tournament_notifications(uuid),
  public.manager_tournaments(),
  public.manager_tournament(uuid),
  public.activate_tournament(uuid, uuid, integer, integer, text, uuid),
  public.dismiss_tournament_request(uuid),
  public.refund_tournament(uuid, integer, text),
  public.stop_tournament(uuid, boolean, text)
  to authenticated;
