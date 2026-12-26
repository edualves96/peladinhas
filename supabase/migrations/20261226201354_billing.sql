-- Billing (M8): €10 a month per team, paid in advance by the admin. The rules are in docs/BILLING.md.
--
-- There's no status to keep right. Which days a team has comes from its trial and from the list of what was paid,
-- worked out each time it's asked for, so nothing has to run on time and a refund undoes itself.
-- It starts switched off (launch_at is null): nobody is charged, paused or told anything.

-- ---------- tables ----------

/* One row. From launch_at on, every team needs a plan. A date still to come only shows the announcement. */
create table private.billing (
  only_row boolean primary key default true check (only_row),
  launch_at timestamptz
);
insert into private.billing default values;

/* Teams that are different: free for good, or trying billing out before the launch. */
create table private.team_billing (
  team_id uuid primary key references public.teams (id) on delete cascade,
  free boolean not null default false,
  testing boolean not null default false
);

/* Who has had their free trial, and with which team. team_id isn't a reference on purpose: closing the team
   doesn't give the trial back. */
create table private.trials (
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null,
  primary key (user_id, team_id)
);
insert into private.trials (user_id, team_id) select admin_id, id from public.teams;

/* Each payment, started or done. They outlive the team and the account, with the names of that day: the owner
   needs them for the invoices. Private, because every member can read everything in teams. */
create table private.plan_payments (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id) on delete set null,
  team_name text not null,
  payer_id uuid references public.profiles (id) on delete set null,
  payer_name text not null,
  -- Zero when it's only for extra places, which then last until the end of what was already paid.
  months smallint not null check (months between 0 and 12),
  packs smallint not null default 0 check (packs between 0 and 3),
  -- How many months of extra places were charged when it's only for places.
  pack_months smallint not null default 0 check (pack_months between 0 and 30),
  amount_cents integer not null check (amount_cents > 0),
  -- They asked for it to start right away, knowing that the days used are paid for.
  consent_at timestamptz not null,
  created_at timestamptz not null,
  session_id text unique,
  session_url text,
  payment_intent text unique,
  paid_at timestamptz,
  refunded_at timestamptz,
  refunded_cents integer check (refunded_cents > 0),
  check ((months = 0) = (pack_months > 0)),
  check (months > 0 or packs > 0),
  check (refunded_at is null or paid_at is not null)
);
create index plan_payments_team_idx on private.plan_payments (team_id, paid_at);
create index plan_payments_payer_idx on private.plan_payments (payer_id);

alter table private.billing enable row level security;
alter table private.team_billing enable row level security;
alter table private.trials enable row level security;
alter table private.plan_payments enable row level security;

-- Null: this team never had a trial, because its admin had used theirs.
alter table public.teams alter column trial_ends_at drop not null;
comment on column public.teams.subscription_status is 'Not used. What a team has is worked out by private.plan_of().';

/* The plan's cost can be split like the pitch money: an expense is about a game or about a payment for the plan. */
alter table public.expenses
  alter column event_id drop not null,
  add column plan_payment_id uuid unique references private.plan_payments (id),
  add column plan_months smallint,
  add column plan_packs smallint,
  add column plan_paid_at timestamptz,
  add constraint expenses_about_check check (
    num_nonnulls(event_id, plan_payment_id) = 1 and num_nonnulls(plan_payment_id, plan_months, plan_packs, plan_paid_at) in (0, 4));

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed',
    'sides_confirmed', 'sides_outdated',
    'plan_trial_ending', 'plan_ending', 'plan_paused'));
-- The other unique rules need a game, a poll or an expense, and these have none.
create unique index notifications_plan_key on public.notifications (user_id, team_id, type, about) where type like 'plan_%';

-- ---------- which days a team has ----------

create function private.lisbon_day(p_at timestamptz)
returns date
language sql stable set search_path = ''
as $$ select (p_at at time zone 'Europe/Lisbon')::date $$;

/* The trial's last day. Teams from before the launch start theirs on launch day. */
create function private.trial_day(p_team_id uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select case when t.created_at < b.launch_at then private.lisbon_day(b.launch_at) + 15 else private.lisbon_day(t.trial_ends_at) end
  from public.teams t cross join private.billing b
  where t.id = p_team_id;
$$;

/* What each payment covers, first and last day included. One starts where the one before ends, so paying early
   loses nothing and paying in the 3 extra days doesn't give them for free. Once the team is paused, it starts
   on the day it was paid. A refund ends it on that day, or undoes it if it hadn't started. */
create function private.plan_periods(p_team_id uuid)
returns table (payment_id uuid, from_day date, to_day date, packs smallint, packs_from date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trial date := private.trial_day(p_team_id);
  v_last date := v_trial;
  v_payment private.plan_payments;
  v_day date;
  v_refunded date;
begin
  for v_payment in
    select * from private.plan_payments p where p.team_id = p_team_id and p.paid_at is not null order by p.paid_at, p.created_at, p.id
  loop
    v_day := private.lisbon_day(v_payment.paid_at);
    v_refunded := private.lisbon_day(v_payment.refunded_at);
    payment_id := v_payment.id;
    packs := v_payment.packs;
    if v_payment.months = 0 then
      from_day := v_day;
      to_day := least(v_last, v_refunded);
      packs_from := v_day;
      if v_last >= from_day and to_day >= from_day then
        return next;
      end if;
    else
      from_day := case when v_last is null or v_day > v_last + 3 then v_day else v_last + 1 end;
      -- The second one is for whoever starts on the 31st: a month later is the 28th, not the 27th.
      to_day := least(v_refunded, greatest(
        (from_day + make_interval(months => v_payment.months))::date - 1,
        (from_day - 1 + make_interval(months => v_payment.months))::date));
      -- Extra places bought during the trial are there at once. Later on they come with the months they were paid with.
      packs_from := case when v_last is not distinct from v_trial then least(v_day, from_day) else from_day end;
      if to_day >= from_day then
        v_last := to_day;
        return next;
      end if;
    end if;
  end loop;
end;
$$;

/* Where a team stands now. last_day: the last one with a trial or a payment. After it come 3 more, and then it's
   paused. Without any day at all (someone's second team), it's paused from the start. */
create function private.plan_of(p_team_id uuid, out enforced boolean, out free boolean, out on_trial boolean,
  out last_day date, out paused boolean, out packs integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.lisbon_day(private.clock());
  v_trial date := private.trial_day(p_team_id);
  v_paid date;
begin
  select coalesce(x.free, false), not coalesce(x.free, false) and (coalesce(x.testing, false) or coalesce(b.launch_at <= private.clock(), false))
    into free, enforced
    from private.billing b left join private.team_billing x on x.team_id = p_team_id;
  select max(p.to_day) into v_paid from private.plan_periods(p_team_id) p;
  last_day := greatest(v_trial, v_paid);
  on_trial := v_paid is null and v_trial is not null;
  paused := enforced and coalesce(v_today > last_day + 3, true);
  select coalesce(sum(p.packs), 0) into packs from private.plan_periods(p_team_id) p
    where v_today between p.packs_from and p.to_day + case when p.to_day = last_day then 3 else 0 end;
end;
$$;

/* A game on a day the team doesn't have. A game from before the pause goes on as usual: answers that were waiting
   for signal still arrive, and what was paid for the pitch can still be written down. */
create function private.event_paused(p_team_id uuid, p_starts_at timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$ select p.paused and coalesce(private.lisbon_day(p_starts_at) > p.last_day + 3, true) from private.plan_of(p_team_id) p $$;

create function private.member_limit(p_team_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$ select t.max_members + 5 * (private.plan_of(t.id)).packs from public.teams t where t.id = p_team_id $$;

-- ---------- what a paused team can't do ----------

/* On the tables, so no way in is forgotten. Cancelling a game, taking a guest out, leaving, open polls and
   settling old debts all keep working. */
create function private.refuse_when_paused()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_paused boolean;
begin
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

create trigger event_series_not_paused before insert on public.event_series for each row execute function private.refuse_when_paused();
-- Only real changes: when someone deletes their account, created_by is emptied, and that has to work.
create trigger events_not_paused before insert or update of starts_at, venue_id, min_players, cost_cents, status, reminded_at on public.events
  for each row execute function private.refuse_when_paused();
create trigger polls_not_paused before insert on public.polls for each row execute function private.refuse_when_paused();
-- Not inside another trigger: when a found player joins the team, their yes to a game moves over by itself.
create trigger rsvps_not_paused before insert or update of status on public.rsvps
  for each row when (pg_trigger_depth() = 0) execute function private.refuse_when_paused();
create trigger event_guests_not_paused before insert on public.event_guests for each row execute function private.refuse_when_paused();
create trigger event_sides_not_paused before insert on public.event_sides for each row execute function private.refuse_when_paused();
create trigger player_invites_not_paused before insert on public.player_invites for each row execute function private.refuse_when_paused();
create trigger expenses_not_paused before insert on public.expenses for each row execute function private.refuse_when_paused();

/* As in M2, and a paused team gets no more weekly games. */
create or replace function private.create_series_events(p_series_id uuid, p_today date)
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
  from (
    select * from public.event_series x
    where x.active and (p_series_id is null or x.id = p_series_id) and not (private.plan_of(x.team_id)).paused
  ) s
  cross join lateral generate_series(
    greatest(0, (p_today - s.starts_on + 6) / 7),
    greatest(0, (p_today + 27 - s.starts_on) / 7)) as week
  cross join lateral (select s.starts_on + 7 * week as day) d
  cross join lateral (select private.lisbon_time(d.day, s.start_time) as starts_at) t
  where t.starts_at > now()
  on conflict (series_id, series_date) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- teams: trials and places ----------

/* As in M1, and only the first team someone makes has a free trial. Until the launch they all do: it's then that they start. */
create or replace function private.create_team(p_name text, p_city text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_launched boolean := (select coalesce(launch_at <= v_now, false) from private.billing);
  v_trial boolean;
  v_team uuid;
begin
  -- Also the lock that makes two teams made at the same moment wait for each other.
  perform 1 from public.profiles where id = v_user for no key update;
  if not found then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  if (select count(*) from public.teams where admin_id = v_user) >= 5 then
    raise exception 'too_many_teams' using errcode = 'P0001';
  end if;
  v_trial := not v_launched or not exists (select 1 from private.trials where user_id = v_user);
  insert into public.teams (name, city, admin_id, captain_id, created_at, trial_ends_at)
    values (btrim(p_name), btrim(p_city), v_user, v_user, v_now, case when v_trial then v_now + interval '15 days' end)
    returning id into v_team;
  insert into public.team_members (team_id, user_id) values (v_team, v_user);
  insert into public.team_invites (team_id, code, created_by) values (v_team, private.new_invite_code(), v_user);
  if v_trial then
    insert into private.trials (user_id, team_id) values (v_user, v_team);
  end if;
  return v_team;
end;
$$;

/* A team closed before the launch never got to use its trial. */
create function private.forget_unused_trial()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select launch_at is null or launch_at > private.clock() from private.billing) then
    delete from private.trials where team_id = old.id;
  end if;
  return null;
end;
$$;
create trigger teams_forget_unused_trial after delete on public.teams for each row execute function private.forget_unused_trial();

/* As in M1, with the extra places. When they run out nobody is taken out, but nobody else can join. */
create or replace function private.enforce_member_limit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.teams where id = new.team_id for update;
  if (select count(*) from public.team_members where team_id = new.team_id) >= private.member_limit(new.team_id) then
    raise exception 'team_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function private.invite_preview(p_code text)
returns table (team_id uuid, name text, city text, max_members smallint, members bigint, admin_name text, already_member boolean)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.city, private.member_limit(t.id)::smallint,
    (select count(*) from public.team_members m where m.team_id = t.id),
    a.display_name,
    exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = (select auth.uid()))
  from public.team_invites i
  join public.teams t on t.id = i.team_id
  join public.profiles a on a.id = t.admin_id
  where i.code = upper(btrim(p_code)) and (select auth.uid()) is not null;
$$;

-- ---------- what the app shows ----------

/* How many months 5 extra places would cost if bought now, to last until the end of what's paid. A month already
   started counts whole. Null when nothing is paid from today on: then they come with the next payment. */
create function private.pack_months(p_team_id uuid)
returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_from date := greatest(private.lisbon_day(private.clock()), private.trial_day(p_team_id) + 1);
  v_last date := (select max(to_day) from private.plan_periods(p_team_id));
  v_months integer := 1;
begin
  if v_last is null or v_last < private.lisbon_day(private.clock()) then
    return null;
  end if;
  while (v_from + make_interval(months => v_months))::date <= v_last loop
    v_months := v_months + 1;
  end loop;
  return v_months;
end;
$$;

/* Packs already paid for from today on, at their most. */
create function private.packs_ahead(p_team_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(p.packs) filter (where x.months > 0), 0) + coalesce(sum(p.packs) filter (where x.months = 0), 0)
  from private.plan_periods(p_team_id) p join private.plan_payments x on x.id = p.payment_id
  where p.to_day >= private.lisbon_day(private.clock());
$$;

/* A team's plan, for anyone in it. Only the admin sees the payments. */
create function private.team_plan(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_team public.teams;
  v_plan record;
  v_launch timestamptz := (select launch_at from private.billing);
begin
  perform private.require_member(p_team_id, v_user);
  select * into strict v_team from public.teams where id = p_team_id;
  select * into v_plan from private.plan_of(p_team_id);
  return jsonb_build_object(
    'team', jsonb_build_object('id', v_team.id, 'name', v_team.name),
    'is_admin', v_team.admin_id = v_user,
    'on', v_plan.enforced,
    'free', v_plan.free,
    'launch_day', case when not v_plan.enforced and not v_plan.free and v_launch > private.clock() then private.lisbon_day(v_launch) end,
    'on_trial', v_plan.on_trial,
    'last_day', v_plan.last_day,
    'packs', v_plan.packs,
    'places', private.member_limit(p_team_id),
    'members', (select count(*) from public.team_members where team_id = p_team_id),
    'pack_months', private.pack_months(p_team_id),
    'packs_ahead', private.packs_ahead(p_team_id),
    'payments', case when v_team.admin_id = v_user then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'paid_at', p.paid_at, 'months', p.months, 'packs', p.packs, 'cents', p.amount_cents,
          'from_day', d.from_day, 'to_day', d.to_day, 'refunded_cents', p.refunded_cents, 'payer', p.payer_name, 'is_mine', p.payer_id = v_user, 'expense_id', x.id)
        order by p.paid_at desc)
      from private.plan_payments p
      left join private.plan_periods(p_team_id) d on d.payment_id = p.id
      left join public.expenses x on x.plan_payment_id = p.id
      where p.team_id = p_team_id and p.paid_at is not null), '[]') end);
end;
$$;

/* What a new team of mine would start with: nothing to pay yet ('off'), 'trial', or 'no_trial'. */
create function private.new_team_plan()
returns text
language sql stable security definer set search_path = ''
as $$
  select case when b.launch_at is null or b.launch_at > private.clock() then 'off'
    when exists (select 1 from private.trials where user_id = private.require_user()) then 'no_trial' else 'trial' end
  from private.billing b;
$$;

-- ---------- paying ----------

create function private.plan_cents(p_months integer, p_packs integer, p_pack_months integer)
returns integer
language sql immutable set search_path = ''
as $$ select case when p_months > 0 then p_months * (1000 + 300 * p_packs) else p_pack_months * 300 * p_packs end $$;

/* The admin wants to pay. The price is set here, never by the app. The start-payment function then opens Stripe's
   page for it. Asking for the same again within half an hour leads to the same page, not to a second payment. */
create function private.start_plan_payment(p_team_id uuid, p_months integer, p_packs integer, p_consent boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_team public.teams := private.lock_team_as_admin(p_team_id);
  v_plan record;
  v_pack_months integer := 0;
  v_payment private.plan_payments;
begin
  select * into v_plan from private.plan_of(p_team_id);
  if not v_plan.enforced then
    raise exception 'plan_off' using errcode = 'P0001';
  end if;
  if p_consent is distinct from true then
    raise exception 'no_consent' using errcode = 'P0001';
  end if;
  if p_months is null or p_months not between 0 and 12 or p_packs is null or p_packs not between 0 and 3 or p_months + p_packs = 0 then
    raise exception 'bad_plan' using errcode = '23514';
  end if;
  if p_months > 0 then
    -- Someone paying again and again by mistake.
    if v_plan.last_day > private.lisbon_day(v_now) + 366 then
      raise exception 'paid_far_ahead' using errcode = 'P0001';
    end if;
  else
    v_pack_months := private.pack_months(p_team_id);
    if v_pack_months is null then
      raise exception 'bad_plan' using errcode = '23514';
    end if;
    if private.packs_ahead(p_team_id) + p_packs > 3 then
      raise exception 'too_many_packs' using errcode = 'P0001';
    end if;
  end if;

  select * into v_payment from private.plan_payments
    where team_id = p_team_id and payer_id = v_user and paid_at is null and months = p_months and packs = p_packs
      and pack_months = v_pack_months and created_at > v_now - interval '30 minutes'
    order by created_at desc limit 1;
  if v_payment.id is null then
    if (select count(*) from private.plan_payments where team_id = p_team_id and paid_at is null and created_at > v_now - interval '1 hour') >= 20 then
      raise exception 'too_many_tries' using errcode = 'P0001';
    end if;
    insert into private.plan_payments (team_id, team_name, payer_id, payer_name, months, packs, pack_months, amount_cents, consent_at, created_at)
      select v_team.id, v_team.name, v_user, display_name, p_months, p_packs, v_pack_months, private.plan_cents(p_months, p_packs, v_pack_months), v_now, v_now
      from public.profiles where id = v_user
      returning * into v_payment;
  end if;
  return jsonb_build_object('id', v_payment.id, 'team_id', v_payment.team_id, 'team', v_payment.team_name, 'months', v_payment.months,
    'packs', v_payment.packs, 'cents', v_payment.amount_cents, 'created_at', v_payment.created_at, 'url', v_payment.session_url);
end;
$$;

create function private.save_plan_session(p_payment_id uuid, p_session_id text, p_url text)
returns void
language sql security definer set search_path = ''
as $$ update private.plan_payments set session_id = p_session_id, session_url = p_url where id = p_payment_id and paid_at is null $$;

/* Stripe says it was paid. Only once per payment, however many times Stripe says it. The booked games come back
   by themselves, and the weekly ones that weren't created during the pause are created here. */
create function private.confirm_plan_payment(p_payment_id uuid, p_session_id text, p_payment_intent text, p_cents integer, p_currency text, p_paid_at timestamptz)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_payment private.plan_payments;
begin
  select * into v_payment from private.plan_payments where id = p_payment_id for update;
  if v_payment.id is null then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;
  if v_payment.paid_at is not null then
    if v_payment.payment_intent is distinct from p_payment_intent then
      raise exception 'paid_twice' using errcode = 'P0001';
    end if;
    return 'already';
  end if;
  if p_cents is distinct from v_payment.amount_cents or lower(p_currency) is distinct from 'eur' then
    raise exception 'wrong_amount' using errcode = 'P0001';
  end if;
  update private.plan_payments
    set paid_at = least(p_paid_at, private.clock()), session_id = p_session_id, session_url = null, payment_intent = p_payment_intent
    where id = v_payment.id;
  perform private.create_series_events(s.id, private.lisbon_today()) from public.event_series s where s.team_id = v_payment.team_id and s.active;
  return 'paid';
end;
$$;

/* The owner gave the money back in Stripe, all of it or part: what was paid for ends that day (see plan_periods). */
create function private.refund_plan_payment(p_payment_intent text, p_cents integer, p_refunded_at timestamptz)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  update private.plan_payments
    set refunded_at = coalesce(refunded_at, least(p_refunded_at, private.clock())), refunded_cents = greatest(refunded_cents, p_cents)
    where payment_intent = p_payment_intent and paid_at is not null;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;
  return 'refunded';
end;
$$;

-- ---------- splitting it ----------

/* Whoever paid for the plan splits it across the team, themselves included. From there on it's an expense like
   the pitch's: "Já paguei", confirming, reminders. */
create function private.record_plan_expense(p_payment_id uuid, p_user_ids uuid[])
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_payment private.plan_payments;
  v_expense public.expenses;
  v_heads integer := (select count(distinct u) from unnest(p_user_ids) u);
begin
  select * into v_payment from private.plan_payments where id = p_payment_id for update;
  if v_payment.id is null or v_payment.payer_id is distinct from v_user or v_payment.team_id is null or v_payment.paid_at is null then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;
  perform private.require_member(v_payment.team_id, v_user);
  if v_payment.refunded_at is not null then
    raise exception 'payment_refunded' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.expenses where plan_payment_id = v_payment.id) then
    raise exception 'already_recorded' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_user_ids) u where not exists (select 1 from public.team_members m where m.team_id = v_payment.team_id and m.user_id = u)) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if not exists (select 1 from unnest(p_user_ids) u where u <> v_user) then
    raise exception 'nobody_to_split' using errcode = 'P0001';
  end if;

  insert into public.expenses (team_id, plan_payment_id, plan_months, plan_packs, plan_paid_at, total_cents, paid_by, payer_name, created_by, created_at)
    select v_payment.team_id, v_payment.id, v_payment.months, v_payment.packs, v_payment.paid_at, v_payment.amount_cents, v_user, display_name, v_user, v_now
    from public.profiles where id = v_user
    returning * into v_expense;
  -- As in record_expense: the difference between two rounded running totals.
  insert into public.expense_shares (expense_id, team_id, user_id, name, plays, guests, amount_cents, confirmed_at, changed_at)
    select v_expense.id, v_expense.team_id, x.u, pr.display_name, true, 0,
      v_expense.total_cents * x.n / v_heads - v_expense.total_cents * (x.n - 1) / v_heads,
      case when x.u = v_user then v_now end, v_now
    from (select u, row_number() over (order by md5(v_expense.id::text || u::text), u)::integer as n from (select distinct unnest(p_user_ids) as u) d) x
    join public.profiles pr on pr.id = x.u;

  perform private.notify_expense(array(select private.still_owes(v_expense)), 'expense_created', v_expense, private.next_awake(v_now));
  perform private.wake_sender();
  return v_expense.id;
end;
$$;

/* As in M6, and the plan's cost has no game: its date is the day it was paid. */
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
        jsonb_build_object('team', t.name, 'kind', coalesce(e.kind, 'plan'), 'starts_at', coalesce(e.starts_at, p_expense.plan_paid_at), 'payer', p_expense.payer_name)
          || case when p_expense.event_id is null then jsonb_build_object('months', p_expense.plan_months) else '{}' end
          || case when u = p_expense.paid_by then jsonb_build_object('total_cents', p_expense.total_cents)
            else jsonb_build_object('amount_cents', s.amount_cents, 'plays', s.plays, 'guests', s.guests) end,
        p_about, private.clock()
      from unnest(p_users) u
      join public.teams t on t.id = p_expense.team_id
      left join public.events e on e.id = p_expense.event_id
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

-- ---------- telling the admin ----------

/* 3 days before the trial ends, 7 days and 1 day before what was paid ends, and on the first day of the pause.
   Looks only at today, so an alert that didn't go out on its day never goes out late, saying the wrong thing. */
create function private.queue_plan_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_today date := private.lisbon_day(v_now);
  v_due record;
  v_count integer := 0;
begin
  if private.next_awake(v_now) <> v_now then
    return 0;
  end if;
  for v_due in
    select t.id, t.name, t.admin_id, p.last_day,
      case when v_today = p.last_day + 4 then 'plan_paused'
        when p.on_trial and v_today = p.last_day - 3 then 'plan_trial_ending'
        when not p.on_trial and v_today in (p.last_day - 7, p.last_day - 1) then 'plan_ending' end as type
    from public.teams t cross join lateral private.plan_of(t.id) p
    where p.enforced
  loop
    continue when v_due.type is null;
    with added as (
      insert into public.notifications (user_id, type, team_id, payload, about, created_at)
        values (v_due.admin_id, v_due.type, v_due.id,
          -- starts_at is for an app that hasn't updated: it skips alerts it doesn't know, but only if they have one.
          jsonb_build_object('team', v_due.name, 'team_id', v_due.id, 'last_day', v_due.last_day, 'days', v_due.last_day - v_today, 'starts_at', v_now),
          v_today, v_now)
        on conflict (user_id, team_id, type, about) where type like 'plan_%' do nothing
        returning id
    )
    insert into private.notification_queue (notification_id, send_after, expires_at)
      select id, v_now, private.lisbon_time(v_today + 1, '00:00') from added;
    if found then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

/* Whether what it says is still true: nobody paid meanwhile, and it's going to whoever is admin now. */
create function private.plan_alert_holds(p_alert public.notifications)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.teams t cross join lateral private.plan_of(t.id) p
    where t.id = p_alert.team_id and t.admin_id = p_alert.user_id and p.enforced
      and p.last_day = (p_alert.payload ->> 'last_day')::date and p.paused = (p_alert.type = 'plan_paused'));
$$;

create function private.read_plan_notifications(p_team_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = private.require_user() and read_at is null and team_id = p_team_id and type like 'plan_%';
$$;

/* As in M3, and nobody is asked about a game that's paused. */
create or replace function private.queue_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_count integer := 0;
  v_due record;
begin
  if private.next_awake(v_now) <> v_now then
    return 0;
  end if;

  for v_due in
    select e as event, case when v_now >= t.last_at then 'reminder_last' else 'reminder_first' end as type
    from public.events e
    cross join lateral (
      select private.alert_time(e.rsvp_deadline - interval '24 hours', e.rsvp_deadline) as first_at,
        private.alert_time(e.rsvp_deadline - interval '3 hours', e.rsvp_deadline) as last_at) t
    where e.status = 'scheduled' and e.starts_at between v_now and v_now + interval '9 days' and not private.event_paused(e.team_id, e.starts_at) and e.rsvp_deadline > v_now
      and case when v_now >= t.last_at then e.created_at < t.last_at else v_now >= t.first_at and e.created_at < t.first_at end
  loop
    v_count := v_count + private.notify(
      array(
        select u from private.not_answered(v_due.event) u
        where not exists (
          select 1 from public.notifications n
          where n.event_id = (v_due.event).id and n.user_id = u and n.created_at > v_now - interval '2 hours')),
      v_due.type, v_due.event, v_now, (v_due.event).rsvp_deadline,
      p_about => ((v_due.event).rsvp_deadline at time zone 'Europe/Lisbon')::date);
  end loop;

  for v_due in
    select e as event, array(select distinct unnest(array[g.admin_id, g.captain_id])) as staff
    from public.events e
    join public.teams g on g.id = e.team_id
    cross join lateral (
      select private.alert_time(least(e.rsvp_deadline, e.starts_at - case when e.rsvp_deadline = e.starts_at then interval '3 hours' else interval '0' end),
        e.starts_at) as at) t
    where e.status = 'scheduled' and e.starts_at between v_now and v_now + interval '9 days' and not private.event_paused(e.team_id, e.starts_at)
      and v_now >= t.at and e.created_at < t.at and private.players_going(e.id) < e.min_players
  loop
    v_count := v_count + private.notify(v_due.staff, 'players_missing', v_due.event, v_now, (v_due.event).starts_at,
      p_about => ((v_due.event).starts_at at time zone 'Europe/Lisbon')::date);
  end loop;
  return v_count;
end;
$$;

-- ---------- the sender ----------

/* As in M7, and now:
   - a paused game only sends what's still true: that it was cancelled or changed, or who's off its list;
   - alerts about the plan go by notification and by email, whatever the person chose for the rest. They only go
     to the admin, and a team stopping isn't something to find out by opening the app. */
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

create function public.team_plan(p_team_id uuid) returns jsonb
  language sql stable set search_path = '' as $$ select private.team_plan(p_team_id) $$;
create function public.new_team_plan() returns text
  language sql stable set search_path = '' as $$ select private.new_team_plan() $$;
create function public.start_plan_payment(p_team_id uuid, p_months integer, p_packs integer, p_consent boolean) returns jsonb
  language sql set search_path = '' as $$ select private.start_plan_payment(p_team_id, p_months, p_packs, p_consent) $$;
create function public.record_plan_expense(p_payment_id uuid, p_user_ids uuid[]) returns uuid
  language sql set search_path = '' as $$ select private.record_plan_expense(p_payment_id, p_user_ids) $$;
create function public.read_plan_notifications(p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.read_plan_notifications(p_team_id) $$;

-- Only the two payment functions (supabase/functions), with the project's secret key.
create function public.save_plan_session(p_payment_id uuid, p_session_id text, p_url text) returns void
  language sql set search_path = '' as $$ select private.save_plan_session(p_payment_id, p_session_id, p_url) $$;
create function public.confirm_plan_payment(p_payment_id uuid, p_session_id text, p_payment_intent text, p_cents integer, p_currency text, p_paid_at timestamptz) returns text
  language sql set search_path = '' as $$ select private.confirm_plan_payment(p_payment_id, p_session_id, p_payment_intent, p_cents, p_currency, p_paid_at) $$;
create function public.refund_plan_payment(p_payment_intent text, p_cents integer, p_refunded_at timestamptz) returns text
  language sql set search_path = '' as $$ select private.refund_plan_payment(p_payment_intent, p_cents, p_refunded_at) $$;

-- ---------- grants ----------

revoke all on private.billing, private.team_billing, private.trials, private.plan_payments from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.team_plan(uuid), private.new_team_plan(), private.start_plan_payment(uuid, integer, integer, boolean),
  private.record_plan_expense(uuid, uuid[]), private.read_plan_notifications(uuid),
  public.team_plan(uuid), public.new_team_plan(), public.start_plan_payment(uuid, integer, integer, boolean),
  public.record_plan_expense(uuid, uuid[]), public.read_plan_notifications(uuid)
  to authenticated;
-- By default this project's public functions are also open to authenticated: these three can't be.
revoke execute on function
  public.save_plan_session(uuid, text, text), public.confirm_plan_payment(uuid, text, text, integer, text, timestamptz),
  public.refund_plan_payment(text, integer, timestamptz)
  from authenticated;
grant execute on function
  private.save_plan_session(uuid, text, text), private.confirm_plan_payment(uuid, text, text, integer, text, timestamptz),
  private.refund_plan_payment(text, integer, timestamptz),
  public.save_plan_session(uuid, text, text), public.confirm_plan_payment(uuid, text, text, integer, text, timestamptz),
  public.refund_plan_payment(text, integer, timestamptz)
  to service_role;

-- ---------- jobs ----------

select cron.schedule('send-notifications', '*/5 * * * *',
  $$ select private.queue_reminders(), private.queue_poll_reminders(), private.queue_expense_reminders(), private.queue_plan_reminders(), private.wake_sender() $$);

-- Payments someone started and never finished. Stripe closes its page after an hour.
select cron.schedule('clean-plan-payments', '50 3 * * *',
  $$ delete from private.plan_payments where paid_at is null and created_at < now() - interval '7 days' $$);
