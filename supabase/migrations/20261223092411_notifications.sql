-- M3: alerts. The bell inbox, the devices that asked for notifications, and who gets told what, when.
--
-- Everything is decided here: a row in notifications is one alert for one person, and the queue beside
-- it says when it may go out. The function "send-notifications" only delivers what it is handed, by
-- push or by email. If it isn't set up, or is down, games are still booked and the inbox still works.

create extension if not exists pg_net with schema extensions;

-- ---------- tables ----------

alter table public.profiles add column email_alerts boolean not null default true;
comment on column public.profiles.email_alerts is 'Emails for people without notifications turned on. Off means only the bell inbox.';

alter table public.events add column reminded_at timestamptz;
comment on column public.events.reminded_at is 'When the captain or admin last used "Lembrar".';
create index events_starts_idx on public.events (starts_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on')),
  team_id uuid references public.teams (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  -- What the text needs. The words themselves are in functions/send-notifications/messages.ts.
  payload jsonb not null default '{}',
  -- The day a reminder is about. One of each kind per person, game and day, even if the hour changes.
  about date,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, event_id, type, about)
);
comment on table public.notifications is 'The bell inbox: one alert for one person.';
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_event_idx on public.notifications (event_id);
create index notifications_team_idx on public.notifications (team_id);

create table private.notification_queue (
  notification_id uuid primary key references public.notifications (id) on delete cascade,
  send_after timestamptz not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0,
  -- Being sent right now. If the sender dies halfway, it's picked up again after this.
  leased_until timestamptz,
  -- Every device refused it or is gone, so it goes by email if that's allowed for its type.
  push_failed boolean not null default false,
  done_at timestamptz,
  outcome text check (outcome in ('push', 'email', 'inbox', 'expired', 'failed')),
  error text,
  check ((done_at is null) = (outcome is null))
);
comment on table private.notification_queue is 'When each alert may go out, and how it went.';
create index notification_queue_due_idx on private.notification_queue (send_after) where done_at is null;
create index notification_queue_email_idx on private.notification_queue (done_at) where outcome = 'email';

create table private.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 2000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}(==)?$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  -- The push service says this address is dead. Kept, so the app knows to ask the browser for another.
  gone_at timestamptz
);
comment on table private.push_subscriptions is 'One row per device with notifications on. The address is a secret: whoever has it can write to that device.';
create index push_subscriptions_user_idx on private.push_subscriptions (user_id);

alter table public.notifications enable row level security;
alter table private.notification_queue enable row level security;
alter table private.push_subscriptions enable row level security;

create policy "notifications: read own" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------- when: nothing between 23:00 and 09:00 ----------

/* The time the alerts go by. The tests replace it, so they don't depend on the hour they run at. */
create function private.clock()
returns timestamptz
language sql stable set search_path = ''
as $$ select now() $$;

/* The same moment, or 09:00 if it falls in the quiet hours. */
create function private.next_awake(p_at timestamptz)
returns timestamptz
language sql stable set search_path = ''
as $$
  select case
    when l.t::time >= '23:00' then private.lisbon_time(l.t::date + 1, '09:00')
    when l.t::time < '09:00' then private.lisbon_time(l.t::date, '09:00')
    else p_at
  end
  from (select p_at at time zone 'Europe/Lisbon' as t) l;
$$;

/* A planned alert that falls in the quiet hours waits for 09:00. If that leaves less than an hour
   before p_before, it goes out at 22:00 the evening before instead. */
create function private.alert_time(p_at timestamptz, p_before timestamptz)
returns timestamptz
language sql stable set search_path = ''
as $$
  select case
    when w.awake = p_at or w.awake + interval '1 hour' <= p_before then w.awake
    else private.lisbon_time((w.awake at time zone 'Europe/Lisbon')::date - 1, '22:00')
  end
  from (select private.next_awake(p_at) as awake) w;
$$;

-- ---------- what: writing the alerts ----------

create function private.players_going(p_event_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select ((select count(*) from public.rsvps where event_id = p_event_id and status = 'going')
    + (select count(*) from public.event_guests where event_id = p_event_id))::integer;
$$;

create function private.event_payload(p_event public.events)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('team', t.name, 'kind', p_event.kind, 'starts_at', p_event.starts_at, 'deadline', p_event.rsvp_deadline,
    'venue', v.name, 'going', private.players_going(p_event.id), 'min', p_event.min_players)
  from public.teams t, public.venues v
  where t.id = p_event.team_id and v.id = p_event.venue_id;
$$;

/* Members who haven't answered, or took their answer back. */
create function private.not_answered(p_event public.events)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.user_id from public.team_members m
  where m.team_id = p_event.team_id and not exists (
    select 1 from public.rsvps r where r.event_id = p_event.id and r.user_id = m.user_id and r.status is not null);
$$;

/* One alert for each of these people. Returns how many are new. */
create function private.notify(p_users uuid[], p_type text, p_event public.events, p_send_after timestamptz, p_expires_at timestamptz,
  p_extra jsonb default '{}', p_about date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  with added as (
    insert into public.notifications (user_id, type, team_id, event_id, payload, about, created_at)
      select u, p_type, p_event.team_id, p_event.id, private.event_payload(p_event) || p_extra, p_about, private.clock()
      from unnest(p_users) u
      on conflict (user_id, event_id, type, about) do nothing
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, p_send_after, p_expires_at from added;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

/* Takes back alerts about a game that haven't gone out yet. Returns who won't get one after all. */
create function private.take_back(p_event_id uuid, p_type text)
returns uuid[]
language sql security definer set search_path = ''
as $$
  with gone as (
    delete from public.notifications n using private.notification_queue q
      where q.notification_id = n.id and n.event_id = p_event_id and n.type = p_type
        and q.done_at is null and q.leased_until is null
      returning n.user_id
  )
  select coalesce(array_agg(user_id), '{}') from gone;
$$;

create function private.secret(p_name text)
returns text
language sql stable security definer set search_path = ''
as $$ select decrypted_secret from vault.decrypted_secrets where name = p_name $$;

/* Calls the sender if there's something to send. The call leaves after this transaction commits.
   A problem here must never stop someone from booking a game. */
create function private.wake_sender()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_url text := private.secret('notifications_url');
begin
  if v_url is null then
    return; -- not set up in this database
  end if;
  -- The first call also creates the key pair the devices need to turn notifications on.
  if private.secret('vapid_public') is not null and not exists (
    select 1 from private.notification_queue
    where done_at is null and send_after <= v_now and coalesce(leased_until, v_now) <= v_now
  ) then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notifications-key', private.secret('notifications_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
exception when others then
  raise warning 'wake_sender: %', sqlerrm;
end;
$$;

-- ---------- a new game, a cancelled one, and one that's back on ----------

/* As in M2, plus the alert. A weekly game tells people once, not once per week. */
create or replace function private.create_event(
  p_team_id uuid, p_kind text, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_weekly boolean)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_starts_at timestamptz := private.lisbon_time(p_date, p_time);
  v_venue uuid;
  v_series uuid;
  v_event public.events;
begin
  perform private.lock_team_as_staff(p_team_id);
  perform private.check_start(p_date, p_time);
  if (select count(*) from public.events where team_id = p_team_id and starts_at > now()) >= 60 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  v_venue := private.save_venue(p_team_id, p_venue, p_address);

  if p_weekly then
    insert into public.event_series (team_id, kind, starts_on, start_time, duration_minutes, venue_id,
        min_players, cost_cents, deadline_hours, created_by)
      values (p_team_id, p_kind, p_date, p_time, p_duration_minutes, v_venue, p_min_players, p_cost_cents, p_deadline_hours, v_user)
      returning id into v_series;
    perform private.create_series_events(v_series, private.lisbon_today());
    select * into strict v_event from public.events where series_id = v_series and series_date = p_date;
  else
    insert into public.events (team_id, kind, starts_at, ends_at, venue_id, min_players, cost_cents, deadline_hours, rsvp_deadline, created_by)
      values (p_team_id, p_kind, v_starts_at, v_starts_at + make_interval(mins => p_duration_minutes), v_venue,
        p_min_players, p_cost_cents, p_deadline_hours, private.deadline_for(v_starts_at, p_deadline_hours), v_user)
      returning * into v_event;
  end if;

  perform private.notify(array(select user_id from public.team_members where team_id = p_team_id and user_id <> v_user),
    'event_created', v_event, private.next_awake(private.clock()), v_event.starts_at,
    jsonb_build_object('weekly', coalesce(p_weekly, false)));
  perform private.wake_sender();
  return v_event.id;
end;
$$;

/* As in M2, plus the alert. People who said "Não vou" are left alone, and so is anyone who was never
   told about the thing being undone. Only a cancelled game that starts before 11:00 is worth waking
   someone up for: waiting for 09:00 would tell them too late. */
create or replace function private.set_event_cancelled(p_event_id uuid, p_cancelled boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_user uuid := private.require_user();
  v_awake timestamptz := private.next_awake(private.clock());
  v_never_told uuid[];
begin
  if (v_event.status = 'cancelled') = p_cancelled then
    return;
  end if;
  update public.events set status = case when p_cancelled then 'cancelled' else 'scheduled' end
    where id = v_event.id returning * into v_event;
  v_never_told := private.take_back(v_event.id, case when p_cancelled then 'event_created' else 'event_cancelled' end);
  if p_cancelled then
    v_never_told := v_never_told || private.take_back(v_event.id, 'event_restored');
  end if;
  perform private.notify(
    array(
      select m.user_id from public.team_members m
      left join public.rsvps r on r.event_id = v_event.id and r.user_id = m.user_id
      where m.team_id = v_event.team_id and m.user_id <> v_user and m.user_id <> all (v_never_told)
        and r.status is distinct from 'not_going'),
    case when p_cancelled then 'event_cancelled' else 'event_restored' end, v_event,
    case when p_cancelled and v_event.starts_at < v_awake + interval '2 hours' then private.clock() else v_awake end,
    v_event.starts_at);
  perform private.wake_sender();
end;
$$;

-- ---------- a game that changed ----------

/* Tells the team that a game has another time or another pitch. p_before is how the games were, and
   p_chosen the one being changed: if the next ones changed with it, people hear once, about that one.
   Whoever still has news of the game waiting for the morning gets that, with the new time in it.
   People who said "Não vou" only hear about another time, because that may suit them. */
create function private.notify_changed(p_before public.events[], p_chosen uuid)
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
      where n.event_id = v_event.id and n.type in ('event_created', 'event_restored', 'event_changed')
        and q.done_at is null and q.leased_until is null);
    update private.notification_queue set expires_at = v_event.starts_at where notification_id = any (v_waiting);
    update public.notifications set payload = payload || private.event_payload(v_event) where id = any (v_waiting);

    if v_was.id = p_chosen or not v_chosen_changed then
      perform private.notify(
        array(
          select m.user_id from public.team_members m
          left join public.rsvps r on r.event_id = v_event.id and r.user_id = m.user_id
          where m.team_id = v_event.team_id and m.user_id <> v_user
            and not exists (select 1 from public.notifications n where n.id = any (v_waiting) and n.user_id = m.user_id)
            and (v_event.starts_at <> v_was.starts_at or r.status is distinct from 'not_going')),
        'event_changed', v_event, private.next_awake(private.clock()), v_event.starts_at,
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

/* As in M2, plus the alert. */
create or replace function private.update_event(
  p_event_id uuid, p_date date, p_time time, p_duration_minutes integer, p_venue text, p_address text,
  p_min_players integer, p_cost_cents integer, p_deadline_hours integer, p_scope text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_venue uuid;
  v_series uuid;
  v_before public.events[];
begin
  if v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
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

-- ---------- reminders ----------

/* Runs every 5 minutes and catches up with whatever is due:
   - 24 and 3 hours before answers close, to whoever hasn't answered;
   - when they close and there aren't enough players, to the captain and the admin. If answers stay
     open until the start, that one goes out 3 hours before. It also goes out if someone drops out later.
   A game booked after a reminder was due doesn't get that one, and nobody gets a reminder within 2
   hours of another alert about the same game. */
create function private.queue_reminders()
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
    where e.status = 'scheduled' and e.starts_at between v_now and v_now + interval '9 days' and e.rsvp_deadline > v_now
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
    where e.status = 'scheduled' and e.starts_at between v_now and v_now + interval '9 days'
      and v_now >= t.at and e.created_at < t.at and private.players_going(e.id) < e.min_players
  loop
    v_count := v_count + private.notify(v_due.staff, 'players_missing', v_due.event, v_now, (v_due.event).starts_at,
      p_about => ((v_due.event).starts_at at time zone 'Europe/Lisbon')::date);
  end loop;
  return v_count;
end;
$$;

/* "Lembrar": the captain or admin nudges whoever hasn't answered, once every 12 hours per game.
   Says how many people, how many of them have no notifications on and will only see it in the app, and
   when it goes out: at night it waits for 09:00. */
create function private.remind_event(p_event_id uuid)
returns table (people integer, without_push integer, sends_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_event_as_staff(p_event_id);
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_send_at timestamptz := private.next_awake(v_now);
  v_people uuid[];
begin
  if v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  end if;
  if v_event.reminded_at > v_now - interval '12 hours' then
    raise exception 'reminded_recently' using errcode = 'P0001';
  end if;
  if v_send_at >= v_event.starts_at then
    raise exception 'quiet_hours' using errcode = 'P0001';
  end if;
  v_people := array(select u from private.not_answered(v_event) u where u <> v_user);
  if v_people = '{}' then
    raise exception 'nobody_to_remind' using errcode = 'P0001';
  end if;
  perform private.notify(v_people, 'reminder_manual', v_event, v_send_at, v_event.starts_at);
  update public.events set reminded_at = v_now where id = v_event.id;
  perform private.wake_sender();
  return query select cardinality(v_people),
    (select count(*)::integer from unnest(v_people) u where not exists (select 1 from private.push_subscriptions s where s.user_id = u and s.gone_at is null)),
    v_send_at;
end;
$$;

-- ---------- the sender: takes what's due, and says how it went ----------

create function private.check_sender(p_key text)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_key is distinct from private.secret('notifications_key') or p_key is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

/* Up to 50 alerts that are due, each with the devices or the email address to send it to.
   Checks again right before sending: someone may have answered, or the game may be off. */
create function private.claim_notifications(p_key text)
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
    select n.id, n.type, n.event_id, n.payload, n.created_at, d.devices,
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
  select jsonb_agg(jsonb_build_object('id', id, 'type', type, 'event_id', event_id, 'payload', payload, 'ttl', ttl,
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

/* p_results: [{ id, outcome: 'push' | 'email' | 'no_push' | 'retry' | 'failed', error, gone: [device ids] }].
   'no_push' means no device took it: it comes back once more, to go by email if that's allowed. */
create function private.finish_notifications(p_key text, p_results jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
begin
  perform private.check_sender(p_key);
  -- Google takes a moment to know a device that has just signed up, and calls it gone until then.
  update private.push_subscriptions s set gone_at = v_now
    from jsonb_array_elements(p_results) r, jsonb_array_elements_text(coalesce(r -> 'gone', '[]')) g
    where s.id = g::uuid and s.created_at < v_now - interval '1 hour';
  update private.notification_queue q
    set leased_until = null,
      error = coalesce(left(r.error, 500), q.error),
      push_failed = q.push_failed or r.outcome = 'no_push',
      send_after = case when r.outcome = 'retry' then v_now + q.attempts * interval '5 minutes' else q.send_after end,
      done_at = case when r.outcome in ('push', 'email', 'failed') then v_now end,
      outcome = case when r.outcome in ('push', 'email', 'failed') then r.outcome end
    from jsonb_to_recordset(p_results) as r (id uuid, outcome text, error text)
    where q.notification_id = r.id and q.done_at is null;
end;
$$;

/* The key pair that identifies us to Apple, Google and Mozilla. Made once by the sender, and never
   replaced: every device would have to turn notifications on again. Returns the public one in use. */
create function private.save_vapid_keys(p_key text, p_public text, p_private text)
returns text
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.check_sender(p_key);
  perform pg_advisory_xact_lock(hashtext('vapid_keys'));
  if private.secret('vapid_public') is null then
    perform vault.create_secret(p_private, 'vapid_private', 'Web push: signs our messages. Never replace.');
    perform vault.create_secret(p_public, 'vapid_public', 'Web push: the devices get this one. Never replace.');
  end if;
  return private.secret('vapid_public');
end;
$$;

-- ---------- every player: this device, and the bell ----------

create function private.push_public_key()
returns text
language sql stable security definer set search_path = ''
as $$ select private.secret('vapid_public') $$;

/* Turns notifications on for this device, or confirms they still are: the app calls it on every open.
   A device belongs to whoever is logged in on it. p_welcome sends it a message, to show that it works.
   False means the address is dead: the app must ask the browser for another and call again. */
create function private.save_push_device(p_endpoint text, p_p256dh text, p_auth text, p_welcome boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_id uuid;
begin
  -- Only the browsers' own services, so nobody can point our sender at another address.
  if p_endpoint !~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' then
    raise log 'push service refused: %', left(split_part(p_endpoint, '/', 3), 200);
    raise exception 'push_not_supported' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.push_subscriptions where endpoint = p_endpoint and gone_at is not null) then
    return false;
  end if;
  insert into private.push_subscriptions as s (user_id, endpoint, p256dh, auth)
    values (v_user, p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, last_used_at = now();
  -- 10 devices each. The one unused for longest makes room.
  delete from private.push_subscriptions where id in (
    select id from private.push_subscriptions where user_id = v_user order by (endpoint = p_endpoint) desc, last_used_at desc offset 10);
  if not p_welcome then
    return true;
  end if;

  delete from public.notifications where user_id = v_user and type = 'push_on';
  insert into public.notifications (user_id, type, created_at, read_at) values (v_user, 'push_on', private.clock(), private.clock())
    returning id into v_id;
  insert into private.notification_queue (notification_id, send_after, expires_at)
    values (v_id, private.clock(), private.clock() + interval '10 minutes');
  perform private.wake_sender();
  return true;
end;
$$;

create function private.forget_push_device(p_endpoint text)
returns void
language sql security definer set search_path = ''
as $$ delete from private.push_subscriptions where endpoint = p_endpoint and user_id = private.require_user() $$;

/* Marks my alerts as read: those about one game, or all of them. */
create function private.read_notifications(p_event_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = private.require_user() and read_at is null and (p_event_id is null or event_id = p_event_id);
$$;

/* Someone who leaves the team can't open its games any more, so the alerts about them go too. */
create function private.forget_team_notifications()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.notifications where user_id = old.user_id and team_id = old.team_id;
  return null;
end;
$$;

create trigger team_members_forget_notifications
  after delete on public.team_members
  for each row execute function private.forget_team_notifications();

-- ---------- what the app and the sender can call ----------

create function public.remind_event(p_event_id uuid) returns table (people integer, without_push integer, sends_at timestamptz)
  language sql set search_path = '' as $$ select * from private.remind_event(p_event_id) $$;
create function public.read_notifications(p_event_id uuid default null) returns void
  language sql set search_path = '' as $$ select private.read_notifications(p_event_id) $$;
create function public.push_public_key() returns text
  language sql stable set search_path = '' as $$ select private.push_public_key() $$;
create function public.save_push_device(p_endpoint text, p_p256dh text, p_auth text, p_welcome boolean default false) returns boolean
  language sql set search_path = '' as $$ select private.save_push_device(p_endpoint, p_p256dh, p_auth, p_welcome) $$;
create function public.forget_push_device(p_endpoint text) returns void
  language sql set search_path = '' as $$ select private.forget_push_device(p_endpoint) $$;

create function public.claim_notifications(p_key text) returns jsonb
  language sql set search_path = '' as $$ select private.claim_notifications(p_key) $$;
create function public.finish_notifications(p_key text, p_results jsonb) returns void
  language sql set search_path = '' as $$ select private.finish_notifications(p_key, p_results) $$;
create function public.save_vapid_keys(p_key text, p_public text, p_private text) returns text
  language sql set search_path = '' as $$ select private.save_vapid_keys(p_key, p_public, p_private) $$;

-- ---------- grants ----------

revoke all on public.notifications from anon, authenticated, service_role;
revoke all on private.notification_queue, private.push_subscriptions from public, anon, authenticated, service_role;
grant select on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from M1 and M2 keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.remind_event(uuid), private.read_notifications(uuid), private.push_public_key(),
  private.save_push_device(text, text, text, boolean), private.forget_push_device(text),
  public.remind_event(uuid), public.read_notifications(uuid), public.push_public_key(),
  public.save_push_device(text, text, text, boolean), public.forget_push_device(text)
  to authenticated;

-- The sender logs in with the project's secret key and nothing else can call these.
grant usage on schema private to service_role;
grant execute on function
  private.claim_notifications(text), private.finish_notifications(text, jsonb), private.save_vapid_keys(text, text, text),
  public.claim_notifications(text), public.finish_notifications(text, jsonb), public.save_vapid_keys(text, text, text)
  to service_role;

-- ---------- setting up ----------

-- What the database shows the sender to prove it's the one calling. Made here, so nobody ever sees it.
-- The sender's address (notifications_url) is different in each database, so it's set by hand: see supabase/README.md.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notifications_key', 'Database to send-notifications.');

select cron.schedule('send-notifications', '*/5 * * * *',
  $$ select private.queue_reminders(), private.wake_sender() $$);

-- Old alerts and dead addresses, and the log of these jobs, which would otherwise grow by 300 lines a day.
select cron.schedule('clean-notifications', '40 3 * * *',
  $$ with old as (delete from public.notifications where created_at < now() - interval '60 days'),
       dead as (delete from private.push_subscriptions where gone_at < now() - interval '60 days')
     delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
