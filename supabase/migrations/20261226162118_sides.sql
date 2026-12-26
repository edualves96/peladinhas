-- M7: two even sides, "Coletes" and "Sem coletes".
--
-- The captain's phone works out the sides, because only the captain and the admin can read the scores. The
-- database keeps who is on which side and nothing else: no score, no total, and no order that gives one away.
-- As before, the app only reads the table, and a function that checks who is asking changes it.

-- ---------- table ----------

create table public.event_sides (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  team_id uuid not null,
  side text not null check (side in ('bibs', 'no_bibs')),
  -- A member or a found player...
  user_id uuid references public.profiles (id) on delete cascade,
  -- ...or a friend someone brought. The name stays if they're taken off the list, to tell the captain who's missing.
  guest_id uuid unique references public.event_guests (id) on delete set null,
  guest_name text,
  confirmed_at timestamptz not null,
  unique (event_id, user_id),
  check ((user_id is null) = (guest_name is not null)),
  check (user_id is null or guest_id is null),
  foreign key (event_id, team_id) references public.events (id, team_id) on delete cascade
);
comment on table public.event_sides is 'The sides of a game, as the captain confirmed them. Someone who drops out keeps their row, and has their side back if they return.';
create index event_sides_event_idx on public.event_sides (event_id, team_id);
create index event_sides_user_idx on public.event_sides (user_id);
create index event_sides_team_idx on public.event_sides (team_id);

alter table public.event_sides enable row level security;
-- A found player isn't here: they get their own side from my_game_invites().
create policy "event_sides: members read" on public.event_sides
  for select to authenticated using (team_id in (select private.my_team_ids()));

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed',
    'sides_confirmed', 'sides_outdated'));

-- ---------- who is on which side now ----------

/* Everyone going, with their side if they have one, and whoever has a side but isn't going any more. */
create function private.event_lineup(p_event_id uuid)
returns table (user_id uuid, guest_id uuid, name text, side text, going boolean)
language sql stable security definer set search_path = ''
as $$
  select coalesce(g.user_id, s.user_id), g.guest_id, coalesce(g.name, s.guest_name, p.display_name), s.side, g.name is not null
  from (
    select r.user_id, null::uuid as guest_id, m.display_name as name
      from public.rsvps r join public.profiles m on m.id = r.user_id where r.event_id = p_event_id and r.status = 'going'
    union all
    select e.user_id, case when e.user_id is null then e.id end, e.name from public.event_guests e where e.event_id = p_event_id
  ) g
  full join (select * from public.event_sides where event_id = p_event_id) s on coalesce(s.user_id, s.guest_id) = coalesce(g.user_id, g.guest_id)
  left join public.profiles p on p.id = s.user_id;
$$;

-- ---------- the captain, when people change after the sides were confirmed ----------

/* One alert per game says who dropped out and who has no side. It waits two minutes, so a mistaken tap says
   nothing, and until it goes out it's rewritten instead of adding another.
   p_tell: false when the captain hears about this change some other way. */
create function private.check_sides(p_event_id uuid, p_tell boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_confirmed timestamptz := (select max(confirmed_at) from public.event_sides where event_id = p_event_id);
  v_event public.events;
  v_captain uuid;
  v_state jsonb;
  v_known jsonb;
  v_waiting boolean;
begin
  if v_confirmed is null then
    return;
  end if;
  select * into v_event from public.events where id = p_event_id;
  select captain_id into v_captain from public.teams where id = v_event.team_id;
  -- Without a game or a team, they're being deleted right now, and this with them.
  if v_captain is null or v_event.status = 'cancelled' or v_event.ends_at <= v_now then
    return;
  end if;
  select jsonb_build_object('gone', coalesce(jsonb_agg(name order by name) filter (where not going), '[]'),
      'no_side', coalesce(jsonb_agg(name order by name) filter (where going and side is null), '[]')) into v_state
    from private.event_lineup(p_event_id);

  select jsonb_build_object('gone', n.payload -> 'gone', 'no_side', n.payload -> 'no_side') into v_known
    from public.notifications n join private.notification_queue q on q.notification_id = n.id
    where n.event_id = p_event_id and n.type = 'sides_outdated' and n.user_id = v_captain and n.created_at >= v_confirmed
      and (n.read_at is not null or q.done_at is not null or q.leased_until is not null)
    order by n.created_at desc limit 1;
  with gone as (
    delete from public.notifications n using private.notification_queue q
      where q.notification_id = n.id and n.event_id = p_event_id and n.type = 'sides_outdated'
        and q.done_at is null and q.leased_until is null
      returning n.read_at
  )
  select coalesce(bool_or(read_at is null), false) into v_waiting from gone;

  if v_state = '{"gone": [], "no_side": []}' or v_state = v_known
    or not (v_waiting or (p_tell and (select auth.uid()) is distinct from v_captain)) then
    return;
  end if;
  perform private.notify(array[v_captain], 'sides_outdated', v_event, private.next_awake(v_now + interval '2 minutes'), v_event.ends_at, v_state);
end;
$$;

/* Someone starts or stops going, whichever way: an answer, a guest, an invite, or leaving the team. */
create function private.going_changed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_event_id uuid := case when tg_op = 'DELETE' then old.event_id else new.event_id end;
  v_found uuid;
begin
  if tg_table_name = 'rsvps' then
    if (tg_op <> 'INSERT' and old.status is not distinct from 'going') = (tg_op <> 'DELETE' and new.status is not distinct from 'going') then
      return null;
    end if;
    perform private.check_sides(v_event_id, true);
  else
    v_found := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
    -- When a found player accepts or drops out, the captain already gets the invite's alert.
    perform private.check_sides(v_event_id, v_found is null or v_found is distinct from (select auth.uid()));
  end if;
  return null;
end;
$$;

create trigger rsvps_going_changed after insert or delete or update of status on public.rsvps
  for each row execute function private.going_changed();
create trigger event_guests_going_changed after insert or delete on public.event_guests
  for each row execute function private.going_changed();

/* These alerts are worth something until the game ends, so they follow it when it moves. */
create function private.sides_alerts_follow()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  with waiting as (
    update private.notification_queue q set expires_at = new.ends_at from public.notifications n
      where n.id = q.notification_id and n.event_id = new.id and n.type in ('sides_confirmed', 'sides_outdated') and q.done_at is null
      returning n.id
  )
  update public.notifications set payload = payload || private.event_payload(new) where id in (select id from waiting);
  return null;
end;
$$;

create trigger events_sides_alerts_follow after update of starts_at, ends_at on public.events
  for each row when (new.starts_at <> old.starts_at or new.ends_at <> old.ends_at) execute function private.sides_alerts_follow();

-- ---------- the captain and admin: confirming the sides ----------

/* Each id is a user's, or a guest's for a friend someone brought. Until the game ends, because it's often done at
   the pitch. Whoever dropped out a moment ago is skipped, and whoever has just joined stays without a side. */
create function private.set_sides(p_event_id uuid, p_bibs uuid[], p_no_bibs uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
  v_event public.events;
  v_before jsonb;
  v_heard jsonb;
  v_tell record;
begin
  select * into v_event from public.events where id = p_event_id;
  if v_event.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  perform private.lock_team_as_staff(v_event.team_id);
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  if v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  end if;
  if v_event.ends_at <= v_now then
    raise exception 'game_over' using errcode = 'P0001';
  end if;
  if (select count(*) <> count(distinct x) from unnest(p_bibs || p_no_bibs) x) then
    raise exception 'bad_sides' using errcode = '23514';
  end if;

  select coalesce(jsonb_object_agg(user_id, side), '{}') into v_before
    from private.event_lineup(v_event.id) where user_id is not null and going and side is not null;
  -- The last thing each player knows: from an alert that went out, or that they read in the app.
  select coalesce(jsonb_object_agg(user_id, side), '{}') into v_heard from (
    select distinct on (n.user_id) n.user_id, n.payload ->> 'side' as side
    from public.notifications n join private.notification_queue q on q.notification_id = n.id
    where n.event_id = v_event.id and n.type = 'sides_confirmed'
      and (n.read_at is not null or q.done_at is not null or q.leased_until is not null)
    order by n.user_id, n.created_at desc) h;

  delete from public.event_sides where event_id = v_event.id;
  -- In the order of the ids: the order the app sends could follow the scores.
  insert into public.event_sides (event_id, team_id, side, user_id, guest_id, guest_name, confirmed_at)
    select v_event.id, v_event.team_id, case when coalesce(l.user_id, l.guest_id) = any (p_bibs) then 'bibs' else 'no_bibs' end,
      l.user_id, l.guest_id, case when l.user_id is null then l.name end, v_now
    from private.event_lineup(v_event.id) l
    where l.going and coalesce(l.user_id, l.guest_id) = any (p_bibs || p_no_bibs)
    order by coalesce(l.user_id, l.guest_id);
  if (select count(distinct side) from public.event_sides where event_id = v_event.id) < 2 then
    raise exception 'side_empty' using errcode = 'P0001';
  end if;

  -- An alert still waiting for the morning that isn't true any more never goes out.
  delete from public.notifications n using private.notification_queue q
    where q.notification_id = n.id and n.event_id = v_event.id and n.type = 'sides_confirmed'
      and q.done_at is null and q.leased_until is null
      and not exists (select 1 from public.event_sides s where s.event_id = n.event_id and s.user_id = n.user_id and s.side = n.payload ->> 'side');
  -- Everyone the first time. After that, only whoever is on another side than the one they know, or had none.
  for v_tell in
    select s.side, coalesce(s.heard <> s.side, false) as changed, array_agg(s.user_id) as users
    from (select user_id, side, v_heard ->> user_id::text as heard, v_before ->> user_id::text as before
      from public.event_sides where event_id = v_event.id and user_id is not null and user_id <> v_user) s
    where (s.before is null or (s.heard is distinct from s.side and not (s.before = s.side and s.heard is null)))
      and not exists (
        select 1 from public.notifications n join private.notification_queue q on q.notification_id = n.id
        where n.event_id = v_event.id and n.type = 'sides_confirmed' and n.user_id = s.user_id and q.done_at is null and q.leased_until is null)
    group by 1, 2
  loop
    perform private.notify(v_tell.users, 'sides_confirmed', v_event, private.next_awake(v_now), v_event.ends_at,
      jsonb_build_object('side', v_tell.side, 'changed', v_tell.changed));
  end loop;
  perform private.check_sides(v_event.id, true);
  perform private.wake_sender();
end;
$$;

-- ---------- a found player: their own side ----------

drop function public.my_game_invites();
drop function private.my_game_invites();

/* As in M6, and now with the side they play on, once they've accepted. Nothing about who else is there. */
create function private.my_game_invites()
returns table (event_id uuid, status text, invited_by text, team text, kind text, starts_at timestamptz, ends_at timestamptz,
  cancelled boolean, venue text, address text, lat numeric, lon numeric, each_cents integer, going integer, min_players integer, side text)
language sql stable security definer set search_path = ''
as $$
  select e.id, i.status, b.display_name, t.name, e.kind, e.starts_at, e.ends_at, e.status = 'cancelled',
    case when s.shown then v.name end, case when s.shown then v.address end, case when s.shown then v.lat end, case when s.shown then v.lon end,
    case when s.shown then round(e.cost_cents::numeric / e.min_players)::integer end,
    case when s.shown then private.players_going(e.id) end, case when s.shown then e.min_players::integer end,
    case when i.status = 'accepted' then (select x.side from public.event_sides x where x.event_id = e.id and x.user_id = i.user_id) end
  from public.player_invites i
  join public.events e on e.id = i.event_id
  join public.teams t on t.id = e.team_id
  join public.venues v on v.id = e.venue_id
  left join public.profiles b on b.id = i.invited_by
  cross join lateral (select i.status not in ('full', 'removed') as shown) s
  where i.user_id = (select auth.uid())
    and (e.ends_at > private.clock() or (i.status = 'accepted' and e.ends_at > private.clock() - interval '30 days'))
  order by e.starts_at, e.id;
$$;

-- ---------- the sender ----------

/* As in M6, and someone who isn't on that side any more, or isn't going, isn't told about it. */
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

create function public.set_sides(p_event_id uuid, p_bibs uuid[], p_no_bibs uuid[]) returns void
  language sql set search_path = '' as $$ select private.set_sides(p_event_id, p_bibs, p_no_bibs) $$;
create function public.my_game_invites()
  returns table (event_id uuid, status text, invited_by text, team text, kind text, starts_at timestamptz, ends_at timestamptz,
    cancelled boolean, venue text, address text, lat numeric, lon numeric, each_cents integer, going integer, min_players integer, side text)
  language sql stable set search_path = '' as $$ select * from private.my_game_invites() $$;

-- ---------- grants ----------

revoke all on public.event_sides from anon, authenticated, service_role;
grant select on public.event_sides to authenticated;
grant select, insert, update, delete on public.event_sides to service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.set_sides(uuid, uuid[], uuid[]), private.my_game_invites(),
  public.set_sides(uuid, uuid[], uuid[]), public.my_game_invites()
  to authenticated;
