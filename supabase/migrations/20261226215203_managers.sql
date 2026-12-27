-- The Gestor dashboard (M9): the people who run the app see its numbers, and activate or end a team's plan by hand.
-- The rules are in docs/GESTOR.md. With it the plan can be launched without Stripe.
--
-- Activating by hand writes a normal payment, so the days, the places, the history and splitting the cost all
-- work as before. Ending a plan is a date that stops everything from before it.

-- ---------- tables ----------

/* Who runs the app. The owner is the only one who chooses the others, and is set by hand, never by the app. */
create table private.managers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  is_owner boolean not null default false,
  added_at timestamptz not null default now()
);
create unique index managers_one_owner on private.managers (is_owner) where is_owner;

/* Whether teams can pay online. While they can't, the app offers to ask for the plan instead. */
alter table private.billing add column online_payments boolean not null default false;

/* Extra places for a team that's free for good. The others pay for theirs, in plan_payments. */
alter table private.team_billing add column packs smallint not null default 0 check (packs between 0 and 3);

alter table private.plan_payments
  add column by_hand boolean not null default false,
  alter column consent_at drop not null,
  drop constraint plan_payments_amount_cents_check,
  drop constraint plan_payments_refunded_cents_check,
  -- By hand it can be an offer, and nobody ticked the box unless they asked for it in the app.
  add constraint plan_payments_amount_cents_check check (amount_cents > 0 or (by_hand and amount_cents = 0)),
  add constraint plan_payments_refunded_cents_check check (refunded_cents > 0 or (by_hand and refunded_cents = 0)),
  add constraint plan_payments_consent_check check (by_hand or consent_at is not null);

/* When someone ended a team's plan. What the team had from before that moment stops on that day: the trial, what
   was paid, or being free for good. */
create table private.plan_ends (
  team_id uuid not null references public.teams (id) on delete cascade,
  ended_at timestamptz not null,
  primary key (team_id, ended_at)
);

/* A team's admin asking for the plan. One open per team. */
create table private.plan_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  months smallint not null check (months between 0 and 12),
  packs smallint not null check (packs between 0 and 3),
  pack_months smallint not null check (pack_months between 0 and 30),
  consent_at timestamptz not null,
  created_at timestamptz not null,
  closed_at timestamptz,
  outcome text check (outcome in ('activated', 'dismissed', 'replaced')),
  check (months > 0 or packs > 0),
  check ((closed_at is null) = (outcome is null))
);
create unique index plan_requests_open_key on private.plan_requests (team_id) where closed_at is null;
create index plan_requests_team_idx on private.plan_requests (team_id, created_at);
create index plan_requests_user_idx on private.plan_requests (user_id);

/* Who did what. It outlives the team and the people, with the names of that day. */
create table private.manager_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null,
  manager_id uuid references public.profiles (id) on delete set null,
  manager_name text not null,
  action text not null check (action in ('activated', 'freed', 'ended', 'refunded', 'dismissed', 'manager_added', 'manager_removed')),
  team_id uuid references public.teams (id) on delete set null,
  team_name text,
  months smallint,
  packs smallint,
  cents integer,
  note text check (length(note) between 1 and 200),
  -- Who was added or removed.
  person_name text
);
create index manager_log_at_idx on private.manager_log (at desc);
create index manager_log_team_idx on private.manager_log (team_id, at desc);
create index manager_log_manager_idx on private.manager_log (manager_id);

alter table private.managers enable row level security;
alter table private.plan_ends enable row level security;
alter table private.plan_requests enable row level security;
alter table private.manager_log enable row level security;

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed',
    'sides_confirmed', 'sides_outdated',
    'plan_trial_ending', 'plan_ending', 'plan_paused', 'plan_requested', 'plan_activated'));

-- ---------- which days a team has ----------

/* The ends that count for the trial and the last day. One from before the launch doesn't: the 15 free days that
   start on launch day are for every team. */
create function private.plan_ends_that_count(p_team_id uuid)
returns setof timestamptz
language sql stable security definer set search_path = ''
as $$
  select e.ended_at from private.plan_ends e cross join private.billing b left join private.team_billing x on x.team_id = e.team_id
  where e.team_id = p_team_id and (coalesce(x.testing, false) or e.ended_at >= b.launch_at);
$$;

/* As in M8, and:
   - until there's a launch day, it's never over. That way months activated already wait for it, instead of
     running out while everything is free;
   - it stops on the day someone ended the plan. */
create or replace function private.trial_day(p_team_id uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  -- least() skips an empty value, so a team that never had a trial needs its own case.
  select case when d.day is not null then least(d.day, (select private.lisbon_day(min(e)) from private.plan_ends_that_count(p_team_id) e)) end
  from public.teams t cross join private.billing b left join private.team_billing x on x.team_id = t.id
  cross join lateral (select case
    when b.launch_at is null and not coalesce(x.testing, false) then greatest(private.lisbon_day(t.trial_ends_at), private.lisbon_day(private.clock()))
    when t.created_at < b.launch_at then private.lisbon_day(b.launch_at) + 15
    else private.lisbon_day(t.trial_ends_at) end as day) d
  where t.id = p_team_id;
$$;

/* As in M8, and ending the plan stops what was paid before, as a refund does. What's paid after it starts the
   next day, or later if the 3 extra days are over too. */
create or replace function private.plan_periods(p_team_id uuid)
returns table (payment_id uuid, from_day date, to_day date, packs smallint, packs_from date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trial date := private.trial_day(p_team_id);
  v_last date := v_trial;
  v_payment private.plan_payments;
  v_day date;
  v_stopped date;
begin
  for v_payment in
    select * from private.plan_payments p where p.team_id = p_team_id and p.paid_at is not null order by p.paid_at, p.created_at, p.id
  loop
    v_day := private.lisbon_day(v_payment.paid_at);
    v_stopped := least(private.lisbon_day(v_payment.refunded_at),
      (select private.lisbon_day(min(e.ended_at)) from private.plan_ends e where e.team_id = p_team_id and e.ended_at > v_payment.paid_at));
    v_last := greatest(v_last, (select private.lisbon_day(max(e)) from private.plan_ends_that_count(p_team_id) e where e <= v_payment.paid_at));
    payment_id := v_payment.id;
    packs := v_payment.packs;
    if v_payment.months = 0 then
      from_day := v_day;
      to_day := least(v_last, v_stopped);
      packs_from := v_day;
      if v_last >= from_day and to_day >= from_day then
        return next;
      end if;
    else
      from_day := case when v_last is null or v_day > v_last + 3 then v_day else v_last + 1 end;
      -- The second one is for whoever starts on the 31st: a month later is the 28th, not the 27th.
      to_day := least(v_stopped, greatest(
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

/* As in M8, and the day someone ended the plan is a last day like any other, so the 3 extra ones come after it.
   Also when the team was free for good and never had any other. */
create or replace function private.plan_of(p_team_id uuid, out enforced boolean, out free boolean, out on_trial boolean,
  out last_day date, out paused boolean, out packs integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.lisbon_day(private.clock());
  v_trial date := private.trial_day(p_team_id);
  v_paid date;
  v_free_packs integer;
begin
  select coalesce(x.free, false), not coalesce(x.free, false) and (coalesce(x.testing, false) or coalesce(b.launch_at <= private.clock(), false)), coalesce(x.packs, 0)
    into free, enforced, v_free_packs
    from private.billing b left join private.team_billing x on x.team_id = p_team_id;
  select max(p.to_day) into v_paid from private.plan_periods(p_team_id) p;
  last_day := greatest(v_trial, v_paid, (select private.lisbon_day(max(e)) from private.plan_ends_that_count(p_team_id) e));
  on_trial := v_paid is null and v_trial is not null and last_day = v_trial;
  paused := enforced and coalesce(v_today > last_day + 3, true);
  select coalesce(sum(p.packs), 0) into packs from private.plan_periods(p_team_id) p
    where v_today between p.packs_from and p.to_day + case when p.to_day = last_day then 3 else 0 end;
  if free then
    packs := greatest(packs, v_free_packs);
  end if;
end;
$$;

-- ---------- what the app shows ----------

/* Whether this team can pay online. One that's trying it out can, even before everyone else. */
create function private.pays_online(p_team_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select b.online_payments or coalesce(x.testing, false) from private.billing b left join private.team_billing x on x.team_id = p_team_id $$;

/* Whether the plan already counts for this team, or would if it weren't free for good. */
create function private.plan_launched(p_team_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(b.launch_at <= private.clock(), false) or coalesce(x.testing, false) from private.billing b left join private.team_billing x on x.team_id = p_team_id $$;

create function private.plan_facts(p_team_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'team', jsonb_build_object('id', t.id, 'name', t.name),
    'on', p.enforced,
    'free', p.free,
    'online', private.pays_online(t.id),
    'launch_day', case when not p.enforced and not p.free and b.launch_at > private.clock() then private.lisbon_day(b.launch_at) end,
    'on_trial', p.on_trial,
    'last_day', p.last_day,
    'packs', p.packs,
    'places', private.member_limit(t.id),
    'members', (select count(*) from public.team_members where team_id = t.id),
    'pack_months', private.pack_months(t.id),
    'packs_ahead', private.packs_ahead(t.id))
  from public.teams t cross join private.billing b cross join lateral private.plan_of(t.id) p
  where t.id = p_team_id;
$$;

/* What was paid, the latest first. Whether it was split across the team is only for the team. */
create function private.plan_history(p_team_id uuid, p_for_team boolean)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'paid_at', p.paid_at, 'months', p.months, 'packs', p.packs, 'cents', p.amount_cents, 'by_hand', p.by_hand,
      'from_day', d.from_day, 'to_day', d.to_day, 'refunded_cents', p.refunded_cents, 'payer', p.payer_name)
      || case when p_for_team then jsonb_build_object('is_mine', coalesce(p.payer_id = (select auth.uid()), false), 'expense_id', x.id) else '{}' end
    order by p.paid_at desc), '[]')
  from private.plan_payments p
  left join private.plan_periods(p_team_id) d on d.payment_id = p.id
  left join public.expenses x on x.plan_payment_id = p.id
  where p.team_id = p_team_id and p.paid_at is not null;
$$;

create function private.open_request(p_team_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'months', r.months, 'packs', r.packs, 'cents', private.plan_cents(r.months, r.packs, r.pack_months), 'asked_at', r.created_at)
  from private.plan_requests r where r.team_id = p_team_id and r.closed_at is null;
$$;

/* As in M8, and whether it can be paid online, and what the admin asked for. */
create or replace function private.team_plan(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_admin boolean;
begin
  perform private.require_member(p_team_id, v_user);
  select admin_id = v_user into strict v_admin from public.teams where id = p_team_id;
  return private.plan_facts(p_team_id) || jsonb_build_object('is_admin', v_admin,
    'payments', case when v_admin then private.plan_history(p_team_id, true) end,
    'request', case when v_admin then private.open_request(p_team_id) end);
end;
$$;

-- ---------- paying ----------

/* Whether these months and extra places can be added to a team. Returns how many months the places would be
   charged for, when it's only for places. */
create function private.check_plan(p_team_id uuid, p_months integer, p_packs integer)
returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_pack_months integer;
begin
  if p_months is null or p_months not between 0 and 12 or p_packs is null or p_packs not between 0 and 3 or p_months + p_packs = 0 then
    raise exception 'bad_plan' using errcode = '23514';
  end if;
  if p_months > 0 then
    -- Someone paying again and again by mistake.
    if (private.plan_of(p_team_id)).last_day > private.lisbon_day(private.clock()) + 366 then
      raise exception 'paid_far_ahead' using errcode = 'P0001';
    end if;
    return 0;
  end if;
  v_pack_months := private.pack_months(p_team_id);
  if v_pack_months is null then
    raise exception 'bad_plan' using errcode = '23514';
  end if;
  if private.packs_ahead(p_team_id) + p_packs > 3 then
    raise exception 'too_many_packs' using errcode = 'P0001';
  end if;
  return v_pack_months;
end;
$$;

/* As in M8, and only while teams can pay online. */
create or replace function private.start_plan_payment(p_team_id uuid, p_months integer, p_packs integer, p_consent boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_team public.teams := private.lock_team_as_admin(p_team_id);
  v_pack_months integer;
  v_payment private.plan_payments;
begin
  if not (private.plan_of(p_team_id)).enforced then
    raise exception 'plan_off' using errcode = 'P0001';
  end if;
  if not private.pays_online(p_team_id) then
    raise exception 'payments_unavailable' using errcode = 'P0001';
  end if;
  if p_consent is distinct from true then
    raise exception 'no_consent' using errcode = 'P0001';
  end if;
  v_pack_months := private.check_plan(p_team_id, p_months, p_packs);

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

/* The weekly games that weren't created while the team was paused. The booked ones come back by themselves. */
create function private.resume_series(p_team_id uuid)
returns void
language sql security definer set search_path = ''
as $$ select private.create_series_events(s.id, private.lisbon_today()) from public.event_series s where s.team_id = p_team_id and s.active $$;

/* As in M8, and what the team had asked for is settled too. */
create or replace function private.confirm_plan_payment(p_payment_id uuid, p_session_id text, p_payment_intent text, p_cents integer, p_currency text, p_paid_at timestamptz)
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
  update private.plan_requests set closed_at = private.clock(), outcome = 'activated' where team_id = v_payment.team_id and closed_at is null;
  perform private.resume_series(v_payment.team_id);
  return 'paid';
end;
$$;

/* As in M8, and an offer has nothing to split. */
create or replace function private.record_plan_expense(p_payment_id uuid, p_user_ids uuid[])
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
  -- Nor can less than a cent each.
  if v_payment.amount_cents < v_heads or not exists (select 1 from unnest(p_user_ids) u where u <> v_user) then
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

-- ---------- asking for the plan ----------

/* The team's admin asks, and the Gestores get an alert. Asking for the same again does nothing. Asking for
   something else takes the place of what was asked before. */
create function private.request_plan(p_team_id uuid, p_months integer, p_packs integer, p_consent boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_team public.teams := private.lock_team_as_admin(p_team_id);
  v_pack_months integer;
  v_request private.plan_requests;
begin
  if not (private.plan_of(p_team_id)).enforced then
    raise exception 'plan_off' using errcode = 'P0001';
  end if;
  if p_consent is distinct from true then
    raise exception 'no_consent' using errcode = 'P0001';
  end if;
  v_pack_months := private.check_plan(p_team_id, p_months, p_packs);
  if exists (select 1 from private.plan_requests where team_id = p_team_id and closed_at is null and months = p_months and packs = p_packs and pack_months = v_pack_months) then
    return;
  end if;
  if (select count(*) from private.plan_requests where team_id = p_team_id and created_at > v_now - interval '24 hours') >= 3 then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;
  update private.plan_requests set closed_at = v_now, outcome = 'replaced' where team_id = p_team_id and closed_at is null;
  insert into private.plan_requests (team_id, user_id, months, packs, pack_months, consent_at, created_at)
    values (p_team_id, v_user, p_months, p_packs, v_pack_months, v_now, v_now)
    returning * into v_request;

  with added as (
    insert into public.notifications (user_id, type, team_id, payload, created_at)
      select m.user_id, 'plan_requested', v_team.id,
        -- starts_at is for an app that hasn't updated: it skips alerts it doesn't know, but only if they have one.
        jsonb_build_object('team', v_team.name, 'team_id', v_team.id, 'request', v_request.id, 'months', p_months, 'packs', p_packs,
          'cents', private.plan_cents(p_months, p_packs, v_pack_months), 'by', pr.display_name, 'starts_at', v_now),
        v_now
      from private.managers m cross join public.profiles pr where pr.id = v_user
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, private.next_awake(v_now), private.next_awake(v_now) + interval '3 days' from added;
  perform private.wake_sender();
end;
$$;

-- ---------- the Gestores ----------

create function private.require_manager()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  if not exists (select 1 from private.managers where user_id = v_user) then
    raise exception 'not_manager' using errcode = '42501';
  end if;
  return v_user;
end;
$$;

create function private.require_owner()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  if not exists (select 1 from private.managers where user_id = v_user and is_owner) then
    raise exception 'not_manager' using errcode = '42501';
  end if;
  return v_user;
end;
$$;

/* 'owner', 'manager', or nothing for everyone else. */
create function private.my_manager_role()
returns text
language sql stable security definer set search_path = ''
as $$ select case when is_owner then 'owner' else 'manager' end from private.managers where user_id = private.require_user() $$;

create function private.list_managers()
returns table (id uuid, name text, email text, is_owner boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_owner();
  return query select m.user_id, p.display_name, u.email::text, m.is_owner
    from private.managers m join public.profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
    order by m.is_owner desc, m.added_at, m.user_id;
end;
$$;

/* Someone who already has an account. */
create function private.add_manager(p_email text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := private.require_owner();
  v_person public.profiles;
begin
  select p.* into v_person from public.profiles p join auth.users u on u.id = p.id where lower(u.email) = lower(btrim(p_email));
  if v_person.id is null then
    raise exception 'person_not_found' using errcode = 'P0001';
  end if;
  insert into private.managers (user_id, added_at) values (v_person.id, private.clock()) on conflict do nothing;
  if found then
    insert into private.manager_log (at, manager_id, manager_name, action, person_name)
      select private.clock(), v_owner, display_name, 'manager_added', v_person.display_name from public.profiles where id = v_owner;
  end if;
end;
$$;

create function private.remove_manager(p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := private.require_owner();
begin
  delete from private.managers where user_id = p_user_id and not is_owner;
  if found then
    insert into private.manager_log (at, manager_id, manager_name, action, person_name)
      select private.clock(), v_owner, o.display_name, 'manager_removed', p.display_name from public.profiles o cross join public.profiles p where o.id = v_owner and p.id = p_user_id;
  end if;
end;
$$;

-- ---------- what a Gestor sees ----------

/* Every team, the newest first. Only what's in here may ever leave: no scores, votes, debts or places people are. */
create function private.manager_teams()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return (select coalesce(jsonb_agg(private.plan_facts(t.id) || jsonb_build_object('city', t.city, 'created_at', t.created_at,
      'admin', jsonb_build_object('name', p.display_name, 'email', u.email), 'request', private.open_request(t.id)) order by t.created_at desc), '[]')
    from public.teams t join public.profiles p on p.id = t.admin_id join auth.users u on u.id = t.admin_id);
end;
$$;

/* The latest 100, or the latest of one team. */
create function private.manager_log(p_team_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'manager', l.manager_name, 'action', l.action, 'team_id', l.team_id, 'team', l.team_name,
      'months', l.months, 'packs', l.packs, 'cents', l.cents, 'note', l.note, 'person', l.person_name) order by l.at desc), '[]')
    from (select * from private.manager_log x where p_team_id is null or x.team_id = p_team_id order by x.at desc limit 100) l);
end;
$$;

create function private.manager_team(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_team jsonb;
begin
  perform private.require_manager();
  select private.plan_facts(t.id) || jsonb_build_object('city', t.city, 'created_at', t.created_at,
      'admin', jsonb_build_object('name', p.display_name, 'email', u.email), 'request', private.open_request(t.id),
      'launched', private.plan_launched(t.id), 'payments', private.plan_history(t.id, false), 'log', private.manager_log(t.id)) into v_team
    from public.teams t join public.profiles p on p.id = t.admin_id join auth.users u on u.id = t.admin_id
    where t.id = p_team_id;
  if v_team is null then
    raise exception 'team_not_found' using errcode = 'P0001';
  end if;
  return v_team;
end;
$$;

-- ---------- activating and ending ----------

create function private.write_manager_log(p_id uuid, p_manager uuid, p_action text, p_team_id uuid, p_months integer, p_packs integer, p_cents integer, p_note text)
returns void
language sql security definer set search_path = ''
as $$
  insert into private.manager_log (id, at, manager_id, manager_name, action, team_id, team_name, months, packs, cents, note)
    select p_id, private.clock(), p.id, p.display_name, p_action, t.id, t.name, p_months, p_packs, p_cents, nullif(left(btrim(p_note), 200), '')
    from public.profiles p left join public.teams t on t.id = p_team_id where p.id = p_manager;
$$;

/* A team gets months, extra places until the end of what it has (0 months), or everything free for good.
   p_id is made by the app: sent twice, it only counts once. p_request_id is the request on screen: if someone
   else settled it meanwhile, this refuses instead of doing it again. */
create function private.activate_plan(p_id uuid, p_team_id uuid, p_months integer, p_packs integer, p_free boolean, p_cents integer, p_note text, p_request_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_now timestamptz := private.clock();
  v_team public.teams;
  v_request private.plan_requests;
  v_pack_months integer;
  v_plan record;
begin
  select * into v_team from public.teams where id = p_team_id for update;
  if v_team.id is null then
    raise exception 'team_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.manager_log where id = p_id) then
    return 'already';
  end if;
  select * into v_request from private.plan_requests where team_id = p_team_id and closed_at is null for update;
  if p_request_id is not null and p_request_id is distinct from v_request.id then
    raise exception 'request_closed' using errcode = 'P0001';
  end if;

  if p_free then
    if p_packs is null or p_packs not between 0 and 3 then
      raise exception 'bad_plan' using errcode = '23514';
    end if;
    insert into private.team_billing (team_id, free, packs) values (p_team_id, true, p_packs)
      on conflict (team_id) do update set free = true, packs = excluded.packs;
  else
    if (private.plan_of(p_team_id)).free then
      raise exception 'team_is_free' using errcode = 'P0001';
    end if;
    v_pack_months := private.check_plan(p_team_id, p_months, p_packs);
    -- At most what a payment split across the team can be.
    if p_cents is null or p_cents not between 0 and 100000 then
      raise exception 'bad_plan' using errcode = '23514';
    end if;
    insert into private.plan_payments (id, team_id, team_name, payer_id, payer_name, months, packs, pack_months, amount_cents, consent_at, created_at, paid_at, by_hand)
      select p_id, v_team.id, v_team.name, v_team.admin_id, display_name, p_months, p_packs, v_pack_months, p_cents, v_request.consent_at, v_now, v_now, true
      from public.profiles where id = v_team.admin_id;
  end if;

  update private.plan_requests set closed_at = v_now, outcome = 'activated' where id = v_request.id;
  perform private.resume_series(p_team_id);
  perform private.write_manager_log(p_id, v_manager, case when p_free then 'freed' else 'activated' end, p_team_id,
    case when not p_free then p_months end, p_packs, case when not p_free then p_cents end, p_note);

  -- Before the launch nothing changes for the team, so there's nothing to say.
  select * into v_plan from private.plan_of(p_team_id);
  if private.plan_launched(p_team_id) then
    with added as (
      insert into public.notifications (user_id, type, team_id, payload, created_at)
        values (v_team.admin_id, 'plan_activated', v_team.id,
          jsonb_build_object('team', v_team.name, 'team_id', v_team.id, 'months', case when p_free then 0 else p_months end, 'packs', p_packs, 'cents', case when p_free then 0 else p_cents end, 'free', v_plan.free,
            'last_day', v_plan.last_day, 'starts_at', v_now), v_now)
        returning id
    )
    insert into private.notification_queue (notification_id, send_after, expires_at)
      select id, private.next_awake(v_now), private.next_awake(v_now) + interval '3 days' from added;
    perform private.wake_sender();
  end if;
  return 'done';
end;
$$;

/* The plan ends today, then come the 3 extra days, then the pause. Before the launch, it takes back what was
   activated and nothing else. */
create function private.end_plan(p_team_id uuid, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_now timestamptz := private.clock();
  v_plan record;
begin
  perform 1 from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'team_not_found' using errcode = 'P0001';
  end if;
  select * into v_plan from private.plan_of(p_team_id);
  if not (v_plan.free or (v_plan.enforced and coalesce(v_plan.last_day > private.lisbon_day(v_now), false))
      or (not v_plan.enforced and exists (select 1 from private.plan_periods(p_team_id)))) then
    raise exception 'nothing_to_end' using errcode = 'P0001';
  end if;
  insert into private.plan_ends (team_id, ended_at) values (p_team_id, v_now);
  update private.team_billing set free = false, packs = 0 where team_id = p_team_id;
  perform private.write_manager_log(gen_random_uuid(), v_manager, 'ended', p_team_id, null, null, null, p_note);
end;
$$;

/* Money given back by hand, or an activation that was a mistake. One paid with Stripe is refunded there. */
create function private.refund_by_hand(p_payment_id uuid, p_cents integer, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_payment private.plan_payments;
begin
  select * into v_payment from private.plan_payments where id = p_payment_id for update;
  if v_payment.id is null or not v_payment.by_hand then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;
  if v_payment.refunded_at is not null then
    raise exception 'payment_refunded' using errcode = 'P0001';
  end if;
  if p_cents is null or p_cents not between least(1, v_payment.amount_cents) and v_payment.amount_cents then
    raise exception 'bad_plan' using errcode = '23514';
  end if;
  update private.plan_payments set refunded_at = private.clock(), refunded_cents = p_cents where id = p_payment_id;
  perform private.write_manager_log(gen_random_uuid(), v_manager, 'refunded', v_payment.team_id, v_payment.months, v_payment.packs, p_cents, p_note);
end;
$$;

/* It came to nothing. The team can ask again. */
create function private.dismiss_plan_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_request private.plan_requests;
begin
  update private.plan_requests set closed_at = private.clock(), outcome = 'dismissed' where id = p_request_id and closed_at is null returning * into v_request;
  if v_request.id is null then
    raise exception 'request_closed' using errcode = 'P0001';
  end if;
  perform private.write_manager_log(gen_random_uuid(), v_manager, 'dismissed', v_request.team_id, v_request.months, v_request.packs, null, null);
end;
$$;

-- ---------- the numbers ----------

/* Only counts: nothing here says who. Weeks start on Monday, in Portugal, and this one isn't over. */
create function private.manager_stats()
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

/* As in M8, and what the two new ones say has to be true still. */
create or replace function private.plan_alert_holds(p_alert public.notifications)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_alert.type
    when 'plan_requested' then exists (
      select 1 from private.plan_requests r join private.managers m on m.user_id = p_alert.user_id
      where r.id = (p_alert.payload ->> 'request')::uuid and r.closed_at is null)
    when 'plan_activated' then exists (
      select 1 from public.teams t cross join lateral private.plan_of(t.id) p
      where t.id = p_alert.team_id and t.admin_id = p_alert.user_id and p.free = (p_alert.payload ->> 'free')::boolean
        and (p.free or p.last_day = (p_alert.payload ->> 'last_day')::date))
    else exists (
      select 1 from public.teams t cross join lateral private.plan_of(t.id) p
      where t.id = p_alert.team_id and t.admin_id = p_alert.user_id and p.enforced
        and p.last_day = (p_alert.payload ->> 'last_day')::date and p.paused = (p_alert.type = 'plan_paused'))
  end;
$$;

/* As in M8, and it says whether the team can pay online, because that changes what to do about it. */
create or replace function private.queue_plan_reminders()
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
          jsonb_build_object('team', v_due.name, 'team_id', v_due.id, 'last_day', v_due.last_day, 'days', v_due.last_day - v_today, 'starts_at', v_now,
            'online', private.pays_online(v_due.id)),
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

-- ---------- what the app can call ----------

create function public.request_plan(p_team_id uuid, p_months integer, p_packs integer, p_consent boolean) returns void
  language sql set search_path = '' as $$ select private.request_plan(p_team_id, p_months, p_packs, p_consent) $$;
create function public.my_manager_role() returns text
  language sql stable set search_path = '' as $$ select private.my_manager_role() $$;

-- Only for Gestores. Each one checks that by itself.
create function public.manager_stats() returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_stats() $$;
create function public.manager_teams() returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_teams() $$;
create function public.manager_team(p_team_id uuid) returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_team(p_team_id) $$;
create function public.manager_log() returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_log() $$;
create function public.activate_plan(p_id uuid, p_team_id uuid, p_months integer, p_packs integer, p_free boolean, p_cents integer, p_note text, p_request_id uuid default null) returns text
  language sql set search_path = '' as $$ select private.activate_plan(p_id, p_team_id, p_months, p_packs, p_free, p_cents, p_note, p_request_id) $$;
create function public.end_plan(p_team_id uuid, p_note text) returns void
  language sql set search_path = '' as $$ select private.end_plan(p_team_id, p_note) $$;
create function public.refund_by_hand(p_payment_id uuid, p_cents integer, p_note text) returns void
  language sql set search_path = '' as $$ select private.refund_by_hand(p_payment_id, p_cents, p_note) $$;
create function public.dismiss_plan_request(p_request_id uuid) returns void
  language sql set search_path = '' as $$ select private.dismiss_plan_request(p_request_id) $$;
create function public.list_managers() returns table (id uuid, name text, email text, is_owner boolean)
  language sql stable set search_path = '' as $$ select * from private.list_managers() $$;
create function public.add_manager(p_email text) returns void
  language sql set search_path = '' as $$ select private.add_manager(p_email) $$;
create function public.remove_manager(p_user_id uuid) returns void
  language sql set search_path = '' as $$ select private.remove_manager(p_user_id) $$;

-- ---------- grants ----------

revoke all on private.managers, private.plan_ends, private.plan_requests, private.manager_log from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.request_plan(uuid, integer, integer, boolean), private.my_manager_role(),
  private.manager_stats(), private.manager_teams(), private.manager_team(uuid), private.manager_log(uuid),
  private.activate_plan(uuid, uuid, integer, integer, boolean, integer, text, uuid), private.end_plan(uuid, text),
  private.refund_by_hand(uuid, integer, text), private.dismiss_plan_request(uuid),
  private.list_managers(), private.add_manager(text), private.remove_manager(uuid),
  public.request_plan(uuid, integer, integer, boolean), public.my_manager_role(),
  public.manager_stats(), public.manager_teams(), public.manager_team(uuid), public.manager_log(),
  public.activate_plan(uuid, uuid, integer, integer, boolean, integer, text, uuid), public.end_plan(uuid, text),
  public.refund_by_hand(uuid, integer, text), public.dismiss_plan_request(uuid),
  public.list_managers(), public.add_manager(text), public.remove_manager(uuid)
  to authenticated;
