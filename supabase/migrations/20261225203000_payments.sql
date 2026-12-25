-- M5: the pitch money. Someone paid for the pitch, and the app keeps track of who has paid them back.
-- Money never moves through here.
--
-- Same shape as M4: the app only reads these tables, and every change goes through a function that
-- checks who is asking. The alerts use M3's inbox, queue and quiet hours, and never send email.
-- Everything here goes by private.clock(), so the tests can set the time.

-- ---------- tables ----------

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  -- One per game, so two people recording it at the same time can't charge everyone twice.
  event_id uuid not null unique,
  total_cents integer not null check (total_cents between 1 and 100000),
  paid_by uuid references public.profiles (id) on delete set null,
  -- As it was that day. Someone who leaves the team can't be looked up any more, and is still owed.
  payer_name text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  reminded_at timestamptz,
  unique (id, team_id),
  foreign key (event_id, team_id) references public.events (id, team_id) on delete cascade
);
comment on table public.expenses is 'What one game cost and who paid it.';
comment on column public.expenses.reminded_at is 'When "Lembrar" was last used.';
create index expenses_team_idx on public.expenses (team_id);
create index expenses_created_idx on public.expenses (created_at);
create index expenses_paid_by_idx on public.expenses (paid_by);
create index expenses_created_by_idx on public.expenses (created_by);

create table public.expense_shares (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  team_id uuid not null,
  user_id uuid references public.profiles (id) on delete set null,
  name text not null,
  plays boolean not null,
  -- Guests have no account, so whoever brought them pays for them.
  guests smallint not null check (guests between 0 and 20),
  amount_cents integer not null check (amount_cents > 0),
  -- When they said "Já paguei", and when whoever paid the pitch said the money arrived.
  claimed_at timestamptz,
  confirmed_at timestamptz,
  status text not null generated always as (
    case when confirmed_at is not null then 'confirmed' when claimed_at is not null then 'claimed_paid' else 'owed' end) stored,
  -- "Já paguei" can arrive late, from a phone that had no signal. An older tap than this no longer counts.
  changed_at timestamptz not null,
  unique (expense_id, user_id),
  check (plays or guests > 0),
  foreign key (expense_id, team_id) references public.expenses (id, team_id) on delete cascade
);
comment on table public.expense_shares is 'Each person''s part of an expense, guests included. Whoever paid has one too if they played, already settled, so the parts always add up to the total.';
create index expense_shares_user_idx on public.expense_shares (user_id);
create index expense_shares_team_idx on public.expense_shares (team_id);

-- ---------- who can see what: the whole team, and nobody else ----------

alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;

create policy "expenses: members read" on public.expenses
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "expense_shares: members read" on public.expense_shares
  for select to authenticated using (team_id in (select private.my_team_ids()));

-- ---------- alerts about an expense ----------

alter table public.notifications
  add column expense_id uuid references public.expenses (id) on delete cascade,
  add unique (user_id, expense_id, type, about),
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual'));
create index notifications_expense_idx on public.notifications (expense_id);

/* Who still owes and can be told: they haven't said they paid, and they're still in the team. */
create function private.still_owes(p_expense public.expenses)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select s.user_id from public.expense_shares s
  join public.team_members m on m.team_id = s.team_id and m.user_id = s.user_id
  where s.expense_id = p_expense.id and s.status = 'owed';
$$;

/* One alert for each of these people, with what they owe. Whoever paid the pitch gets it without an
   amount. Returns how many are new. */
create function private.notify_expense(p_users uuid[], p_type text, p_expense public.expenses, p_send_after timestamptz, p_about date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  with added as (
    insert into public.notifications (user_id, type, team_id, expense_id, payload, about, created_at)
      select u, p_type, p_expense.team_id, p_expense.id,
        jsonb_build_object('team', t.name, 'kind', e.kind, 'starts_at', e.starts_at, 'payer', p_expense.payer_name, 'total_cents', p_expense.total_cents)
          || case when u = p_expense.paid_by then '{}' else jsonb_build_object('amount_cents', s.amount_cents, 'plays', s.plays, 'guests', s.guests) end,
        p_about, private.clock()
      from unnest(p_users) u
      join public.teams t on t.id = p_expense.team_id
      join public.events e on e.id = p_expense.event_id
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

-- ---------- helpers ----------

/* An expense a member is about to change. The locks keep it, and their place in the team, from changing
   halfway. Someone outside the team gets the same reply as for one that doesn't exist. */
create function private.lock_expense(p_expense_id uuid)
returns public.expenses
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_expense public.expenses;
begin
  select * into v_expense from public.expenses where id = p_expense_id for update;
  if v_expense.id is not null then
    perform 1 from public.team_members where team_id = v_expense.team_id and user_id = v_user for share;
  end if;
  if v_expense.id is null or not found then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  return v_expense;
end;
$$;

create function private.is_staff(p_team_id uuid, p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.teams where id = p_team_id and p_user_id in (admin_id, captain_id)) $$;

-- ---------- recording what a game cost ----------

/* Any member can say they paid. The captain and the admin can also say it for someone else.
   p_people is who shares the cost: [{"user_id": "…", "plays": true, "guests": 1}]. It's a list and not
   just whoever said "Vou", because some don't show up and others come without answering. */
create function private.record_expense(p_event_id uuid, p_paid_by uuid, p_total_cents integer, p_people jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_event public.events := private.lock_event_as_member(p_event_id);
  v_expense public.expenses;
  v_heads integer;
begin
  if v_event.starts_at > v_now then
    raise exception 'game_not_started' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.expenses where event_id = v_event.id) then
    raise exception 'already_recorded' using errcode = 'P0001';
  end if;
  if p_paid_by is distinct from v_user and not private.is_staff(v_event.team_id, v_user) then
    raise exception 'not_staff' using errcode = '42501';
  end if;
  perform private.require_member(v_event.team_id, p_paid_by);
  if jsonb_typeof(p_people) is distinct from 'array' then
    raise exception 'bad_expense' using errcode = '23514';
  end if;

  select sum(coalesce(p.plays, false)::integer + coalesce(p.guests, 0)) into v_heads
    from jsonb_to_recordset(p_people) as p (user_id uuid, plays boolean, guests integer);
  -- Everyone's part is at least a cent.
  if p_total_cents is null or coalesce(v_heads, 0) = 0 or p_total_cents < v_heads
    or (select count(*) <> count(distinct p.user_id) from jsonb_to_recordset(p_people) as p (user_id uuid)) then
    raise exception 'bad_expense' using errcode = '23514';
  end if;
  -- Only people from this team, or who were when they answered.
  if exists (
    select 1 from jsonb_to_recordset(p_people) as p (user_id uuid)
    where not exists (select 1 from public.team_members m where m.team_id = v_event.team_id and m.user_id = p.user_id)
      and not exists (select 1 from public.rsvps r where r.event_id = v_event.id and r.user_id = p.user_id)
      and not exists (select 1 from public.event_guests g where g.event_id = v_event.id and g.added_by = p.user_id)
  ) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if not exists (select 1 from jsonb_to_recordset(p_people) as p (user_id uuid) where p.user_id <> p_paid_by) then
    raise exception 'nobody_to_split' using errcode = 'P0001';
  end if;

  insert into public.expenses (team_id, event_id, total_cents, paid_by, payer_name, created_by, created_at)
    select v_event.team_id, v_event.id, p_total_cents, p_paid_by, display_name, v_user, v_now from public.profiles where id = p_paid_by
    returning * into v_expense;

  -- Each part is the difference between two rounded running totals, so they add up to the cent and nobody
  -- pays more than a cent above anyone else. The order changes from game to game, and so does who gets it.
  insert into public.expense_shares (expense_id, team_id, user_id, name, plays, guests, amount_cents, confirmed_at, changed_at)
    select v_expense.id, v_expense.team_id, x.user_id, pr.display_name, x.plays, x.guests,
      p_total_cents * x.upto / v_heads - p_total_cents * (x.upto - x.heads) / v_heads,
      case when x.user_id = p_paid_by then v_now end, v_now
    from (
      select h.*, sum(h.heads) over (order by md5(v_event.id::text || h.user_id::text), h.user_id)::integer as upto
      from (
        select p.user_id, coalesce(p.plays, false) as plays, coalesce(p.guests, 0) as guests, coalesce(p.plays, false)::integer + coalesce(p.guests, 0) as heads
        from jsonb_to_recordset(p_people) as p (user_id uuid, plays boolean, guests integer)
      ) h
    ) x
    join public.profiles pr on pr.id = x.user_id;

  perform private.notify_expense(
    array(
      select u from (select private.still_owes(v_expense) union select p_paid_by) as t (u) where u <> v_user),
    'expense_created', v_expense, private.next_awake(v_now));
  perform private.wake_sender();
  return v_expense.id;
end;
$$;

/* For a mistake: it goes, with what people had already said, and the game can be recorded again. */
create function private.delete_expense(p_expense_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_expense public.expenses := private.lock_expense(p_expense_id);
begin
  if v_user is distinct from v_expense.paid_by and v_user is distinct from v_expense.created_by and not private.is_staff(v_expense.team_id, v_user) then
    raise exception 'not_payer' using errcode = '42501';
  end if;
  delete from public.expenses where id = v_expense.id;
end;
$$;

-- ---------- paying back ----------

/* "Já paguei", or taking it back. The newest tap wins, as with votes, but it never undoes a payment that
   was confirmed, nor brings back a "Já paguei" that was refused after the tap. Returns how it stands now. */
create function private.claim_share(p_expense_id uuid, p_paid boolean, p_age_seconds double precision)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_expense public.expenses := private.lock_expense(p_expense_id);
  v_at timestamptz := private.clock() - make_interval(secs => least(greatest(coalesce(p_age_seconds, 0), 0), 2592000));
  v_status text;
begin
  update public.expense_shares set claimed_at = case when p_paid then v_at end, changed_at = v_at
    where expense_id = v_expense.id and user_id = v_user and confirmed_at is null and changed_at <= v_at;
  select status into v_status from public.expense_shares where expense_id = v_expense.id and user_id = v_user;
  if v_status is null then
    raise exception 'expense_not_found' using errcode = 'P0001';
  end if;
  return v_status;
end;
$$;

/* Whoever paid the pitch, or the admin, says whether the money arrived. The admin can't confirm their own
   part, unless whoever paid has left the team and there's nobody else to do it.
   - received: it did, whether or not the person had said so;
   - undo: that was a mistake. It goes back to how it was before;
   - not_received: they said "Já paguei", but it didn't. */
create function private.settle_share(p_share_id uuid, p_action text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_expense public.expenses;
  v_share public.expense_shares;
begin
  v_expense := private.lock_expense((select expense_id from public.expense_shares where id = p_share_id));
  select * into strict v_share from public.expense_shares where id = p_share_id for update;
  if v_user is distinct from v_expense.paid_by and (
    not exists (select 1 from public.teams where id = v_expense.team_id and admin_id = v_user)
    or (v_share.user_id = v_user and exists (select 1 from public.team_members where team_id = v_expense.team_id and user_id = v_expense.paid_by))
  ) then
    raise exception 'not_payer' using errcode = '42501';
  end if;
  if v_share.user_id = v_expense.paid_by or p_action is null or p_action not in ('received', 'undo', 'not_received') then
    raise exception 'bad_action' using errcode = '23514';
  end if;
  update public.expense_shares set
      confirmed_at = case p_action when 'received' then coalesce(confirmed_at, v_now) when 'undo' then null else confirmed_at end,
      claimed_at = case when p_action = 'not_received' and confirmed_at is null then null else claimed_at end,
      changed_at = case when p_action = 'not_received' and confirmed_at is null then v_now else changed_at end
    where id = v_share.id
    returning * into v_share;
  return v_share.status;
end;
$$;

-- ---------- reminders ----------

/* "Lembrar", as for games and polls: whoever still owes, once every 12 hours. */
create function private.remind_expense(p_expense_id uuid)
returns table (people integer, without_push integer, sends_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_send_at timestamptz := private.next_awake(v_now);
  v_expense public.expenses := private.lock_expense(p_expense_id);
  v_people uuid[];
begin
  if v_user is distinct from v_expense.paid_by and not private.is_staff(v_expense.team_id, v_user) then
    raise exception 'not_payer' using errcode = '42501';
  end if;
  if v_expense.reminded_at > v_now - interval '12 hours' then
    raise exception 'reminded_recently' using errcode = 'P0001';
  end if;
  v_people := array(select u from private.still_owes(v_expense) u where u <> v_user);
  if v_people = '{}' then
    raise exception 'nobody_owes' using errcode = 'P0001';
  end if;
  perform private.notify_expense(v_people, 'expense_reminder_manual', v_expense, v_send_at);
  update public.expenses set reminded_at = v_now where id = v_expense.id;
  perform private.wake_sender();
  return query select cardinality(v_people),
    (select count(*)::integer from unnest(v_people) u where not exists (select 1 from private.push_subscriptions s where s.user_id = u and s.gone_at is null)),
    v_send_at;
end;
$$;

/* Runs with the other reminders, every 5 minutes. One per person, 3 days after the expense was recorded,
   but not within 2 hours of another alert about it. It only looks at the day it falls due: old alerts
   are deleted after a while, so nothing would show that a reminder had gone out long ago. */
create function private.queue_expense_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_count integer := 0;
  v_expense public.expenses;
begin
  if private.next_awake(v_now) <> v_now then
    return 0;
  end if;
  for v_expense in
    select * from public.expenses where created_at <= v_now - interval '3 days' and created_at > v_now - interval '4 days'
  loop
    v_count := v_count + private.notify_expense(
      array(
        select u from private.still_owes(v_expense) u
        where not exists (
          select 1 from public.notifications n
          where n.expense_id = v_expense.id and n.user_id = u and n.created_at > v_now - interval '2 hours')),
      'expense_reminder', v_expense, v_now, ((v_expense.created_at + interval '3 days') at time zone 'Europe/Lisbon')::date);
  end loop;
  return v_count;
end;
$$;

select cron.schedule('send-notifications', '*/5 * * * *',
  $$ select private.queue_reminders(), private.queue_poll_reminders(), private.queue_expense_reminders(), private.wake_sender() $$);

/* Marks my alerts about one expense as read. */
create function private.read_expense_notifications(p_expense_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = private.require_user() and read_at is null and expense_id = p_expense_id;
$$;

-- ---------- the sender ----------

/* As in M4, and now for expenses too: nothing goes to someone who has paid meanwhile, or says so, and each
   alert says which expense it's about. Expenses aren't in the list of what may go by email either. */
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
      and (n.type <> 'event_cancelled' or e.starts_at >= v_awake + interval '2 hours');

  delete from public.notifications n
    using private.notification_queue q, public.events e
    where q.notification_id = n.id and e.id = n.event_id
      and q.done_at is null and q.send_after <= v_now and coalesce(q.leased_until, v_now) <= v_now
      and case
        when (e.status = 'cancelled') <> (n.type = 'event_cancelled') then true
        when n.type in ('reminder_first', 'reminder_last', 'reminder_manual') then
          exists (select 1 from public.rsvps r where r.event_id = e.id and r.user_id = n.user_id and r.status is not null)
        when n.type = 'players_missing' then private.players_going(e.id) >= e.min_players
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
      case when d.devices is null and p.email_alerts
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
      'devices', coalesce(devices, '[]'), 'email', email)) into v_items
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

create function public.record_expense(p_event_id uuid, p_paid_by uuid, p_total_cents integer, p_people jsonb) returns uuid
  language sql set search_path = '' as $$ select private.record_expense(p_event_id, p_paid_by, p_total_cents, p_people) $$;
create function public.delete_expense(p_expense_id uuid) returns void
  language sql set search_path = '' as $$ select private.delete_expense(p_expense_id) $$;
create function public.claim_share(p_expense_id uuid, p_paid boolean, p_age_seconds double precision default 0) returns text
  language sql set search_path = '' as $$ select private.claim_share(p_expense_id, p_paid, p_age_seconds) $$;
create function public.settle_share(p_share_id uuid, p_action text) returns text
  language sql set search_path = '' as $$ select private.settle_share(p_share_id, p_action) $$;
create function public.remind_expense(p_expense_id uuid) returns table (people integer, without_push integer, sends_at timestamptz)
  language sql set search_path = '' as $$ select * from private.remind_expense(p_expense_id) $$;
create function public.read_expense_notifications(p_expense_id uuid) returns void
  language sql set search_path = '' as $$ select private.read_expense_notifications(p_expense_id) $$;

-- ---------- grants ----------

revoke all on public.expenses, public.expense_shares from anon, authenticated, service_role;
grant select on public.expenses, public.expense_shares to authenticated;
grant select, insert, update, delete on public.expenses, public.expense_shares to service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.record_expense(uuid, uuid, integer, jsonb), private.delete_expense(uuid),
  private.claim_share(uuid, boolean, double precision), private.settle_share(uuid, text),
  private.remind_expense(uuid), private.read_expense_notifications(uuid),
  public.record_expense(uuid, uuid, integer, jsonb), public.delete_expense(uuid),
  public.claim_share(uuid, boolean, double precision), public.settle_share(uuid, text),
  public.remind_expense(uuid), public.read_expense_notifications(uuid)
  to authenticated;
