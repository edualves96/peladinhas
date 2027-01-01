-- M20 — The Coach: a helper inside the app that answers questions and prepares things. See docs/COACH.md.
-- Here are its switch, its limits and the facts it may know. It starts switched off. Nothing here creates anything in a
-- team or a tournament: for that the app calls the same functions as always, after the person's tap.

-- ---------- tables ----------

/* Money is in millionths of a dollar, because that's what the AI is charged in: a message costs around a thousandth of one. */
create table private.coach (
  only_row boolean primary key default true check (only_row),
  -- off: nobody sees it. gestores: only whoever runs the app, to try it.
  state text not null default 'off' check (state in ('off', 'gestores', 'everyone')),
  month_limit bigint not null default 8000000 check (month_limit >= 0),
  daily_messages smallint not null default 20 check (daily_messages between 1 and 200)
);
insert into private.coach default values;

/* Who read what it is and said they're 18 or older. */
create table private.coach_people (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  accepted_at timestamptz not null
);

create table private.coach_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  messages smallint not null check (messages >= 0),
  primary key (user_id, day)
);

/* What each month cost, with what's reserved for the answers on their way. Nobody's in it, so an account that's deleted takes nothing off. */
create table private.coach_months (
  month date primary key,
  spent bigint not null check (spent >= 0)
);

/* One line for each answer on its way. If the function dies halfway, the line stays and what it reserved counts as spent. */
create table private.coach_open (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  day date not null,
  reserved bigint not null,
  at timestamptz not null
);
create index coach_open_user_idx on private.coach_open (user_id);

alter table private.coach enable row level security;
alter table private.coach_people enable row level security;
alter table private.coach_days enable row level security;
alter table private.coach_months enable row level security;
alter table private.coach_open enable row level security;
revoke all on private.coach, private.coach_people, private.coach_days, private.coach_months, private.coach_open from public, anon, authenticated, service_role;

-- ---------- the person ----------

create function private.coach_is_on(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select c.state = 'everyone' or (c.state = 'gestores' and exists (select 1 from private.managers m where m.user_id = p_user_id)) from private.coach c;
$$;

/* Whether the button shows, and how many messages are left today. */
create function private.coach_status()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_today date := private.lisbon_today();
begin
  if not private.coach_is_on(v_user) then
    return jsonb_build_object('on', false);
  end if;
  return (select jsonb_build_object(
      'on', true,
      'accepted', exists (select 1 from private.coach_people p where p.user_id = v_user),
      'left', greatest(c.daily_messages - coalesce((select d.messages from private.coach_days d where d.user_id = v_user and d.day = v_today), 0), 0))
    from private.coach c);
end;
$$;

/* The first time: they know it's an AI, and say they're 18 or older. */
create function private.accept_coach(p_adult boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  if not private.coach_is_on(v_user) then
    raise exception 'coach_off' using errcode = 'P0001';
  end if;
  if p_adult is distinct from true then
    raise exception 'adults_only' using errcode = 'P0001';
  end if;
  insert into private.coach_people (user_id, accepted_at) values (v_user, private.clock()) on conflict do nothing;
end;
$$;

/* A moment as people in Portugal read it: "2027-01-07 21:00". */
create function private.lisbon_text(p_at timestamptz)
returns text
language sql stable set search_path = ''
as $$ select to_char(p_at at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI') $$;

/* The little it knows about whoever is asking: their teams, the next games and the ones still to split. The user_id and the other ids
   never leave the function. Nobody else's name is here. p_team_id is the team on screen, which comes first. */
create function private.coach_context(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
begin
  return jsonb_build_object('user_id', v_user, 'now', private.lisbon_text(v_now), 'teams', (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'admin', t.admin_id = v_user, 'captain', t.captain_id = v_user,
        'paused', p.paused,
        -- Only the admin deals with the plan.
        'plan', case when t.admin_id = v_user then jsonb_build_object('enforced', p.enforced, 'free', p.free, 'on_trial', p.on_trial, 'last_day', p.last_day) end,
        'weekly', exists (select 1 from public.event_series s where s.team_id = t.id and s.active),
        'next', (select coalesce(jsonb_agg(jsonb_build_object('kind', e.kind, 'at', private.lisbon_text(e.starts_at), 'venue', e.venue) order by e.starts_at), '[]')
          from (select e.kind, e.starts_at, v.name as venue from public.events e join public.venues v on v.id = e.venue_id
            where e.team_id = t.id and e.status = 'scheduled' and e.starts_at > v_now order by e.starts_at limit 3) e),
        -- What a new game starts out like: the next one, or else the last one. Not like a match or a tournament's day, which others chose too.
        'usual', (select jsonb_build_object('venue', v.name, 'address', v.address, 'time', to_char(e.starts_at at time zone 'Europe/Lisbon', 'HH24:MI'),
            'duration', round(extract(epoch from e.ends_at - e.starts_at) / 60), 'min_players', e.min_players, 'cost_cents', e.cost_cents, 'deadline_hours', e.deadline_hours)
          from public.events e join public.venues v on v.id = e.venue_id
          where e.team_id = t.id and e.status = 'scheduled' and e.match_id is null and e.tournament_day is null
          order by e.starts_at > v_now desc, abs(extract(epoch from e.starts_at - v_now)) limit 1),
        -- The same ones Pagamentos asks about.
        'unpaid', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'at', private.lisbon_text(e.starts_at), 'venue', e.venue, 'cost_cents', e.cost_cents) order by e.starts_at desc), '[]')
          from (select e.id, e.kind, e.starts_at, e.cost_cents, v.name as venue from public.events e join public.venues v on v.id = e.venue_id
            where e.team_id = t.id and e.status = 'scheduled' and e.starts_at <= v_now and e.starts_at > v_now - interval '30 days'
              and not exists (select 1 from public.expenses x where x.event_id = e.id) order by e.starts_at desc limit 5) e)
      ) order by t.id is distinct from p_team_id, t.created_at, t.id), '[]')
    from (select t.* from public.teams t join public.team_members m on m.team_id = t.id and m.user_id = v_user
      order by t.id is distinct from p_team_id, t.created_at, t.id limit 6) t, private.plan_of(t.id) p));
end;
$$;

-- ---------- the function, with its secret key ----------

/* Takes one of today's messages and sets aside the most it could cost. Returns what's needed to settle it, and how many are left. */
create function private.start_coach_message(p_user_id uuid, p_reserve bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := private.lisbon_today();
  v_month date := date_trunc('month', v_today)::date;
  v_coach private.coach;
  v_used smallint;
  v_id uuid;
begin
  select * into v_coach from private.coach;
  if not private.coach_is_on(p_user_id) then
    raise exception 'coach_off' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.coach_people where user_id = p_user_id) then
    raise exception 'adults_only' using errcode = 'P0001';
  end if;
  if p_reserve is null or p_reserve not between 1 and 1000000 then
    raise exception 'bad_reserve' using errcode = '23514';
  end if;
  -- Each of these is one step that either fits or doesn't, so two messages at once can't both take the last place.
  insert into private.coach_days (user_id, day, messages) values (p_user_id, v_today, 1)
    on conflict (user_id, day) do update set messages = coach_days.messages + 1 where coach_days.messages < v_coach.daily_messages
    returning messages into v_used;
  if v_used is null then
    raise exception 'coach_day_over' using errcode = 'P0001';
  end if;
  insert into private.coach_months (month, spent) values (v_month, 0) on conflict do nothing;
  update private.coach_months set spent = spent + p_reserve where month = v_month and spent + p_reserve <= v_coach.month_limit;
  if not found then
    raise exception 'coach_month_over' using errcode = 'P0001';
  end if;
  -- A good moment to forget: older days say nothing anyone needs, and an answer never takes a whole day.
  delete from private.coach_days where user_id = p_user_id and day < v_today - 31;
  delete from private.coach_open where user_id = p_user_id and at < private.clock() - interval '1 day';
  insert into private.coach_open (user_id, day, reserved, at) values (p_user_id, v_today, p_reserve, private.clock()) returning id into v_id;
  return jsonb_build_object('id', v_id, 'left', v_coach.daily_messages - v_used);
end;
$$;

/* What it really cost takes the place of what was set aside. Zero means the AI was never reached: the message goes back to the person. */
create function private.finish_coach_message(p_id uuid, p_cost bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_open private.coach_open;
begin
  if p_cost is null or p_cost < 0 then
    raise exception 'bad_cost' using errcode = '23514';
  end if;
  delete from private.coach_open where id = p_id returning * into v_open;
  if v_open.id is null then
    return;
  end if;
  -- The day before the month, as above, so that two messages never wait for each other.
  if p_cost = 0 then
    update private.coach_days set messages = messages - 1 where user_id = v_open.user_id and day = v_open.day and messages > 0;
  end if;
  update private.coach_months set spent = greatest(spent - v_open.reserved + p_cost, 0) where month = date_trunc('month', v_open.day)::date;
end;
$$;

-- ---------- what the app and the function call ----------

create function public.coach_status() returns jsonb
  language sql stable set search_path = '' as $$ select private.coach_status() $$;
create function public.accept_coach(p_adult boolean) returns void
  language sql set search_path = '' as $$ select private.accept_coach(p_adult) $$;
create function public.coach_context(p_team_id uuid default null) returns jsonb
  language sql stable set search_path = '' as $$ select private.coach_context(p_team_id) $$;
create function public.start_coach_message(p_user_id uuid, p_reserve bigint) returns jsonb
  language sql set search_path = '' as $$ select private.start_coach_message(p_user_id, p_reserve) $$;
create function public.finish_coach_message(p_id uuid, p_cost bigint) returns void
  language sql set search_path = '' as $$ select private.finish_coach_message(p_id, p_cost) $$;

-- ---------- grants ----------

-- New functions start out callable by everyone (PUBLIC). Only these are new, so the three that are open to visitors stay as they are.
revoke execute on function
  private.coach_is_on(uuid), private.coach_status(), private.accept_coach(boolean), private.lisbon_text(timestamptz), private.coach_context(uuid),
  private.start_coach_message(uuid, bigint), private.finish_coach_message(uuid, bigint),
  public.coach_status(), public.accept_coach(boolean), public.coach_context(uuid), public.start_coach_message(uuid, bigint), public.finish_coach_message(uuid, bigint)
  from public, anon, authenticated;

grant execute on function
  private.coach_status(), private.accept_coach(boolean), private.coach_context(uuid),
  public.coach_status(), public.accept_coach(boolean), public.coach_context(uuid)
  to authenticated;

-- Only the function, with its secret key. Otherwise anyone could use up the month, or write that their messages cost nothing.
grant execute on function
  private.start_coach_message(uuid, bigint), private.finish_coach_message(uuid, bigint),
  public.start_coach_message(uuid, bigint), public.finish_coach_message(uuid, bigint)
  to service_role;
