-- M4: polls. A question for the team with 2 to 6 options, one vote per person, and a day it closes.
--
-- Same shape as M2: the app only reads these tables, and every change goes through a function that
-- checks who is asking. The alerts use M3's inbox, queue and quiet hours. Polls never send email.
-- Everything here goes by private.clock(), so the tests can set the time.

-- ---------- tables ----------

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 3 and 120),
  closes_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  reminded_at timestamptz,
  unique (id, team_id),
  check (closes_at > created_at)
);
comment on table public.polls is 'A question for the whole team. Once it closes, the result never changes.';
comment on column public.polls.reminded_at is 'When the captain or admin last used "Lembrar".';
create index polls_team_idx on public.polls (team_id, closes_at);
create index polls_closes_idx on public.polls (closes_at);
create index polls_created_by_idx on public.polls (created_by);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null,
  team_id uuid not null,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  position smallint not null check (position between 1 and 6),
  unique (poll_id, position),
  unique (poll_id, id),
  foreign key (poll_id, team_id) references public.polls (id, team_id) on delete cascade
);
comment on table public.poll_options is 'What people can choose from.';

create table public.poll_votes (
  poll_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null,
  -- Empty when someone takes their vote back. The row stays, so an older vote can't return.
  option_id uuid,
  answered_at timestamptz not null,
  primary key (poll_id, user_id),
  foreign key (poll_id, team_id) references public.polls (id, team_id) on delete cascade,
  -- The poll is part of the key, so a vote can never point at another poll's option.
  foreign key (poll_id, option_id) references public.poll_options (poll_id, id) on delete cascade
);
comment on table public.poll_votes is 'One vote per person. answered_at is when they tapped, which can be before the vote arrived.';
create index poll_votes_user_idx on public.poll_votes (user_id);

-- ---------- who can see what: the whole team, and nobody else ----------

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

create policy "polls: members read" on public.polls
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "poll_options: members read" on public.poll_options
  for select to authenticated using (team_id in (select private.my_team_ids()));
create policy "poll_votes: members read" on public.poll_votes
  for select to authenticated using (team_id in (select private.my_team_ids()));

-- ---------- alerts about a poll ----------

alter table public.notifications
  add column poll_id uuid references public.polls (id) on delete cascade,
  add unique (user_id, poll_id, type, about),
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual'));
create index notifications_poll_idx on public.notifications (poll_id);

/* Members who haven't voted, or took their vote back. */
create function private.not_voted(p_poll public.polls)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.user_id from public.team_members m
  where m.team_id = p_poll.team_id and not exists (
    select 1 from public.poll_votes v where v.poll_id = p_poll.id and v.user_id = m.user_id and v.option_id is not null);
$$;

/* One alert for each of these people. Returns how many are new. Once the poll closes, it isn't worth sending. */
create function private.notify_poll(p_users uuid[], p_type text, p_poll public.polls, p_send_after timestamptz, p_about date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  with added as (
    insert into public.notifications (user_id, type, team_id, poll_id, payload, about, created_at)
      select u, p_type, p_poll.team_id, p_poll.id,
        -- An app that hasn't updated since M3 skips alerts it doesn't know, but only if they have a starts_at.
        jsonb_build_object('team', t.name, 'question', p_poll.question, 'closes_at', p_poll.closes_at, 'starts_at', p_poll.closes_at),
        p_about, private.clock()
      from unnest(p_users) u, public.teams t where t.id = p_poll.team_id
      on conflict (user_id, poll_id, type, about) do nothing
      returning id
  )
  insert into private.notification_queue (notification_id, send_after, expires_at)
    select id, p_send_after, p_poll.closes_at from added;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------- the captain and admin: create and remind ----------

create function private.create_poll(p_team_id uuid, p_question text, p_options text[], p_days integer)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_options text[] := array(select btrim(o) from unnest(p_options) with ordinality as x (o, n) order by n);
  v_poll public.polls;
begin
  perform private.lock_team_as_staff(p_team_id);
  if cardinality(v_options) not between 2 and 6 or p_days is null or p_days not between 1 and 30
    or (select count(distinct lower(o)) from unnest(v_options) o) <> cardinality(v_options) then
    raise exception 'bad_poll' using errcode = '23514';
  end if;
  if (select count(*) from public.polls where team_id = p_team_id and closes_at > v_now) >= 20 then
    raise exception 'too_many_polls' using errcode = 'P0001';
  end if;
  insert into public.polls (team_id, question, closes_at, created_by, created_at)
    values (p_team_id, btrim(p_question), v_now + p_days * interval '24 hours', v_user, v_now)
    returning * into v_poll;
  insert into public.poll_options (poll_id, team_id, label, position)
    select v_poll.id, v_poll.team_id, o, n from unnest(v_options) with ordinality as x (o, n);

  perform private.notify_poll(array(select user_id from public.team_members where team_id = p_team_id and user_id <> v_user),
    'poll_created', v_poll, private.next_awake(v_now));
  perform private.wake_sender();
  return v_poll.id;
end;
$$;

/* "Lembrar", as for games: whoever hasn't voted, once every 12 hours. */
create function private.remind_poll(p_poll_id uuid)
returns table (people integer, without_push integer, sends_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_send_at timestamptz := private.next_awake(v_now);
  v_poll public.polls;
  v_people uuid[];
begin
  select * into v_poll from public.polls where id = p_poll_id;
  if v_poll.id is null then
    raise exception 'poll_not_found' using errcode = 'P0001';
  end if;
  perform private.lock_team_as_staff(v_poll.team_id);
  select * into strict v_poll from public.polls where id = p_poll_id for update;
  if v_poll.closes_at <= v_now then
    raise exception 'poll_closed' using errcode = 'P0001';
  end if;
  if v_poll.reminded_at > v_now - interval '12 hours' then
    raise exception 'reminded_recently' using errcode = 'P0001';
  end if;
  if v_send_at >= v_poll.closes_at then
    raise exception 'quiet_hours' using errcode = 'P0001';
  end if;
  v_people := array(select u from private.not_voted(v_poll) u where u <> v_user);
  if v_people = '{}' then
    raise exception 'nobody_to_remind' using errcode = 'P0001';
  end if;
  perform private.notify_poll(v_people, 'poll_reminder_manual', v_poll, v_send_at);
  update public.polls set reminded_at = v_now where id = v_poll.id;
  perform private.wake_sender();
  return query select cardinality(v_people),
    (select count(*)::integer from unnest(v_people) u where not exists (select 1 from private.push_subscriptions s where s.user_id = u and s.gone_at is null)),
    v_send_at;
end;
$$;

-- ---------- every member: vote ----------

/* The newest tap wins, as with games (see set_rsvp). But a vote has to arrive before the poll closes,
   whenever it was tapped: once people have seen the result, it can't change. An empty option takes the
   vote back. Returns the one that counts now. */
create function private.vote_poll(p_poll_id uuid, p_option_id uuid, p_age_seconds double precision)
returns table (option_id uuid, answered_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_poll public.polls;
begin
  select * into v_poll from public.polls where id = p_poll_id;
  if v_poll.id is not null then
    -- Keeps their place in the team from changing halfway.
    perform 1 from public.team_members where team_id = v_poll.team_id and user_id = v_user for share;
  end if;
  -- Someone outside the team gets the same reply as for a poll that doesn't exist.
  if v_poll.id is null or not found or (p_option_id is not null and not exists (
    select 1 from public.poll_options o where o.poll_id = v_poll.id and o.id = p_option_id)) then
    raise exception 'poll_not_found' using errcode = 'P0001';
  end if;
  if v_poll.closes_at <= v_now then
    raise exception 'poll_closed' using errcode = 'P0001';
  end if;
  insert into public.poll_votes as v (poll_id, user_id, team_id, option_id, answered_at)
    values (v_poll.id, v_user, v_poll.team_id, p_option_id,
      greatest(v_poll.created_at, v_now - make_interval(secs => least(greatest(coalesce(p_age_seconds, 0), 0), 2592000))))
    on conflict (poll_id, user_id) do update
    set option_id = excluded.option_id, answered_at = excluded.answered_at
    where v.answered_at <= excluded.answered_at;
  return query select v.option_id, v.answered_at from public.poll_votes v where v.poll_id = v_poll.id and v.user_id = v_user;
end;
$$;

/* Someone who leaves the team no longer counts in polls that are still open. Closed ones keep their result. */
create function private.forget_open_votes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.poll_votes v using public.polls p
    where v.poll_id = p.id and v.team_id = old.team_id and v.user_id = old.user_id and p.closes_at > private.clock();
  return null;
end;
$$;

create trigger team_members_forget_open_votes
  after delete on public.team_members
  for each row execute function private.forget_open_votes();

/* Marks my alerts about one poll as read. */
create function private.read_poll_notifications(p_poll_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.notifications set read_at = now()
  where user_id = private.require_user() and read_at is null and poll_id = p_poll_id;
$$;

-- ---------- the reminder, 24 hours before a poll closes ----------

/* Runs with the ones for games, every 5 minutes. Whoever hasn't voted gets one, but not within 2 hours
   of another alert about the same poll. A poll open for a single day has none: it would come together
   with the news of the poll itself. */
create function private.queue_poll_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_count integer := 0;
  v_poll public.polls;
begin
  if private.next_awake(v_now) <> v_now then
    return 0;
  end if;
  for v_poll in
    select * from public.polls
    where closes_at > v_now and closes_at <= v_now + interval '24 hours' and created_at < closes_at - interval '24 hours'
  loop
    v_count := v_count + private.notify_poll(
      array(
        select u from private.not_voted(v_poll) u
        where not exists (
          select 1 from public.notifications n
          where n.poll_id = v_poll.id and n.user_id = u and n.created_at > v_now - interval '2 hours')),
      'poll_reminder', v_poll, v_now, (v_poll.closes_at at time zone 'Europe/Lisbon')::date);
  end loop;
  return v_count;
end;
$$;

select cron.schedule('send-notifications', '*/5 * * * *',
  $$ select private.queue_reminders(), private.queue_poll_reminders(), private.wake_sender() $$);

-- ---------- the sender ----------

/* As in M3, and now for polls too: nothing goes to someone who has voted meanwhile, and each alert says
   which poll it's about. Polls aren't in the list of what may go by email. */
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
    select n.id, n.type, n.event_id, n.poll_id, n.payload, n.created_at, d.devices,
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
  select jsonb_agg(jsonb_build_object('id', id, 'type', type, 'event_id', event_id, 'poll_id', poll_id, 'payload', payload, 'ttl', ttl,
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

create function public.create_poll(p_team_id uuid, p_question text, p_options text[], p_days integer) returns uuid
  language sql set search_path = '' as $$ select private.create_poll(p_team_id, p_question, p_options, p_days) $$;
create function public.vote_poll(p_poll_id uuid, p_option_id uuid, p_age_seconds double precision default 0)
  returns table (option_id uuid, answered_at timestamptz)
  language sql set search_path = '' as $$ select * from private.vote_poll(p_poll_id, p_option_id, p_age_seconds) $$;
create function public.remind_poll(p_poll_id uuid) returns table (people integer, without_push integer, sends_at timestamptz)
  language sql set search_path = '' as $$ select * from private.remind_poll(p_poll_id) $$;
create function public.read_poll_notifications(p_poll_id uuid) returns void
  language sql set search_path = '' as $$ select private.read_poll_notifications(p_poll_id) $$;

-- ---------- grants ----------

revoke all on public.polls, public.poll_options, public.poll_votes from anon, authenticated, service_role;
grant select on public.polls, public.poll_options, public.poll_votes to authenticated;
grant select, insert, update, delete on public.polls, public.poll_options, public.poll_votes to service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.create_poll(uuid, text, text[], integer), private.vote_poll(uuid, uuid, double precision),
  private.remind_poll(uuid), private.read_poll_notifications(uuid),
  public.create_poll(uuid, text, text[], integer), public.vote_poll(uuid, uuid, double precision),
  public.remind_poll(uuid), public.read_poll_notifications(uuid)
  to authenticated;
