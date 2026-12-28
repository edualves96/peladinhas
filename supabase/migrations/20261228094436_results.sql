-- M11: the result of a match between teams (docs/MATCHES.md, part 2).
--
-- Each team says what the score was, and who of its own played and scored. Whether it counts is worked out from what
-- the two said and when, every time someone looks. Nothing stores it, so nothing has to run when the 48 hours end.
-- Everything here goes by private.clock(), so the tests can set the time.

-- ---------- tables ----------

create table private.match_scores (
  match_id uuid not null references private.matches (id) on delete cascade,
  by_home boolean not null,
  home_goals smallint not null check (home_goals between 0 and 99),
  away_goals smallint not null check (away_goals between 0 and 99),
  -- When this team last said something new. The 48 hours start here.
  said_at timestamptz not null,
  -- Whether it also wrote who played. "Confirmar" is one tap, and only agrees with the score.
  lineup_saved boolean not null,
  primary key (match_id, by_home)
);
comment on table private.match_scores is 'What each team says the score was. It belongs to the match, so it stays when one of the teams is deleted.';
alter table private.match_scores enable row level security;

create table private.match_players (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  -- A member or a found player...
  user_id uuid references public.profiles (id) on delete cascade,
  -- ...or a friend someone brought.
  guest_id uuid references public.event_guests (id) on delete cascade,
  goals smallint not null check (goals between 0 and 99),
  unique (event_id, user_id),
  unique (event_id, guest_id),
  check (num_nulls(user_id, guest_id) = 1)
);
comment on table private.match_players is 'Who played a match for one team, and their goals. It goes with the team, unlike the score.';
create index match_players_user_idx on private.match_players (user_id);
create index match_players_guest_idx on private.match_players (guest_id);
alter table private.match_players enable row level security;

-- For the alert when a match ends.
create index events_matches_end_idx on public.events (ends_at) where match_id is not null;

alter table public.notifications
  drop constraint notifications_type_check,
  add constraint notifications_type_check check (type in ('event_created', 'event_changed', 'event_cancelled', 'event_restored',
    'reminder_first', 'reminder_last', 'reminder_manual', 'players_missing', 'push_on',
    'poll_created', 'poll_reminder', 'poll_reminder_manual',
    'expense_created', 'expense_reminder', 'expense_reminder_manual',
    'player_invited', 'invite_accepted', 'invite_left', 'invite_full', 'invite_removed',
    'sides_confirmed', 'sides_outdated',
    'plan_trial_ending', 'plan_ending', 'plan_paused', 'plan_requested', 'plan_activated',
    'match_challenged', 'match_accepted', 'match_declined', 'match_change_proposed', 'match_change_declined', 'match_left',
    'result_missing', 'result_written', 'result_disputed', 'result_confirmed'));

-- ---------- how it stands ----------

create function private.match_lineup(p_event_id uuid)
returns table (id uuid, user_id uuid, name text, goals smallint)
language sql stable security definer set search_path = ''
as $$
  select coalesce(l.user_id, l.guest_id), l.user_id, coalesce(p.display_name, g.name), l.goals
  from private.match_players l
  left join public.profiles p on p.id = l.user_id
  left join public.event_guests g on g.id = l.guest_id
  where l.event_id = p_event_id;
$$;

/* The score as one team sees it: theirs first, and what the other one says if it's something else.
   - waiting: only one team said it, less than 48 hours ago;
   - disputed: each one says something different;
   - final: both say the same, or nobody answered in time, or there's no other team to answer.
   Null while nobody wrote it. The version changes with anything someone could write over without having seen it. */
create function private.match_result(p_event public.events,
  out linked boolean, out state text, out us integer, out them integer, out mine boolean, out their_us integer, out their_them integer,
  out counts_at timestamptz, out lineup_saved boolean, out version text)
language sql stable security definer set search_path = ''
as $$
  with said as (
    select s.by_home = h.home as ours, s.said_at, s.lineup_saved,
      case when h.home then s.home_goals else s.away_goals end::integer as us, case when h.home then s.away_goals else s.home_goals end::integer as them
    from (select home_team_id is not distinct from p_event.team_id as home from private.matches where id = p_event.match_id) h
    join private.match_scores s on s.match_id = p_event.match_id
  )
  select l.linked, x.state, coalesce(o.us, t.us), coalesce(o.them, t.them), o.said_at is not null, t.us, t.them,
    case when x.state = 'waiting' then coalesce(o.said_at, t.said_at) + interval '48 hours' end, coalesce(o.lineup_saved, false),
    case when x.state is not null then md5(row(o.us, o.them, t.us, t.them, o.lineup_saved,
      (select string_agg(p.id || ':' || p.goals, ',' order by p.id) from private.match_lineup(p_event.id) p))::text) end
  from (select exists (select 1 from public.events e where e.match_id = p_event.match_id and e.id <> p_event.id) as linked) l
  left join said o on o.ours
  left join said t on not t.ours
  cross join lateral (
    select case
      when o.said_at is null and t.said_at is null then null
      when not l.linked or (o.us = t.us and o.them = t.them) then 'final'
      when o.said_at is not null and t.said_at is not null then 'disputed'
      when coalesce(o.said_at, t.said_at) + interval '48 hours' <= private.clock() then 'final'
      else 'waiting' end as state) x;
$$;

-- ---------- writing it ----------

/* A match whose result a captain or admin is about to write. The locks are the ones everything else about a match
   takes, in the same order. */
create function private.lock_match_to_score(p_event_id uuid)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  v_match private.matches := private.lock_match((select match_id from public.events where id = p_event_id));
  v_event public.events;
begin
  select * into v_event from public.events where id = p_event_id;
  if v_event.id is null or v_match.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  perform private.lock_team_as_staff(v_event.team_id);
  select * into v_event from public.events where id = p_event_id for update;
  if v_event.id is null then
    raise exception 'game_not_found' using errcode = 'P0001';
  elsif v_event.status = 'cancelled' then
    raise exception 'game_cancelled' using errcode = 'P0001';
  elsif v_event.starts_at > private.clock() then
    raise exception 'game_not_started' using errcode = 'P0001';
  elsif private.event_paused(v_event.team_id, v_event.starts_at) then
    raise exception 'team_paused' using errcode = 'P0001';
  end if;
  return v_event;
end;
$$;

/* One team says the score. The other's captain and admin hear about it only if it's news to them. */
create function private.say_match_score(p_event public.events, p_us integer, p_them integer, p_lineup_saved boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_home boolean := (select home_team_id is not distinct from p_event.team_id from private.matches where id = p_event.match_id);
  v_other public.events := private.other_event(p_event);
  v_before record;
  v_after record;
begin
  select * into v_before from private.match_result(p_event);
  insert into private.match_scores as s (match_id, by_home, home_goals, away_goals, said_at, lineup_saved)
    values (p_event.match_id, v_home, case when v_home then p_us else p_them end, case when v_home then p_them else p_us end, v_now, p_lineup_saved)
    on conflict (match_id, by_home) do update
      set home_goals = excluded.home_goals, away_goals = excluded.away_goals, lineup_saved = s.lineup_saved or excluded.lineup_saved,
        said_at = case when s.home_goals = excluded.home_goals and s.away_goals = excluded.away_goals then s.said_at else excluded.said_at end;
  if v_other.id is null or v_before.state is not distinct from 'final' or (v_before.mine and v_before.us = p_us and v_before.them = p_them) then
    return;
  end if;

  select * into v_after from private.match_result(p_event);
  perform private.take_back(v_other.id, 'result_written'), private.take_back(v_other.id, 'result_disputed');
  -- The score is the one just said, with the team that gets the alert first. In a dispute, also what that team had said.
  perform private.notify(private.staff_to_tell(v_other.team_id),
    case v_after.state when 'waiting' then 'result_written' when 'disputed' then 'result_disputed' else 'result_confirmed' end,
    v_other, private.next_awake(v_now), coalesce(v_after.counts_at, v_now + interval '3 days'),
    jsonb_build_object('us', p_them, 'them', p_us)
      || case when v_after.state = 'disputed' then jsonb_build_object('was_us', v_after.their_them, 'was_them', v_after.their_us) else '{}'::jsonb end);
  perform private.wake_sender();
end;
$$;

/* The score, who played and who scored, all at once. p_players has the same ids as the sides, a user's or a guest's:
   [{"id": "…", "goals": 2}]. p_version is what was on the screen: the captain and the admin get "Como ficou?" at the same
   time, and neither may wipe out what the other wrote. Once the score counts, only the players can change. */
create function private.save_match_result(p_event_id uuid, p_us integer, p_them integer, p_players jsonb, p_version text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_match_to_score(p_event_id);
  v_result record;
begin
  select * into v_result from private.match_result(v_event);
  if v_result.version is distinct from p_version then
    raise exception 'match_changed' using errcode = 'P0001';
  elsif p_us is null or p_them is null or p_us not between 0 and 99 or p_them not between 0 and 99 or jsonb_typeof(p_players) is distinct from 'array' then
    raise exception 'bad_result' using errcode = '23514';
  elsif v_result.linked and v_result.state = 'final' and (p_us <> v_result.us or p_them <> v_result.them) then
    raise exception 'result_closed' using errcode = 'P0001';
  end if;

  if exists (select 1 from jsonb_to_recordset(p_players) as p (id uuid, goals integer) where p.id is null or p.goals is null or p.goals not between 0 and 99)
    or (select count(*) <> count(distinct p.id) from jsonb_to_recordset(p_players) as p (id uuid)) then
    raise exception 'bad_result' using errcode = '23514';
  elsif (select sum(p.goals) from jsonb_to_recordset(p_players) as p (goals integer)) > p_us then
    raise exception 'too_many_scorers' using errcode = 'P0001';
  end if;

  with people as (
    select user_id, null::uuid as guest_id from public.team_members where team_id = v_event.team_id
    -- Someone who has left the team since can still have played.
    union select user_id, null from public.rsvps where event_id = v_event.id and status is not null
    union select user_id, case when user_id is null then id end from public.event_guests where event_id = v_event.id
    union select user_id, guest_id from private.match_players where event_id = v_event.id
  ), gone as (
    delete from private.match_players l where l.event_id = v_event.id
      and not exists (select 1 from jsonb_to_recordset(p_players) as p (id uuid) where p.id = coalesce(l.user_id, l.guest_id))
  ), kept as (
    update private.match_players l set goals = p.goals from jsonb_to_recordset(p_players) as p (id uuid, goals integer)
      where l.event_id = v_event.id and p.id = coalesce(l.user_id, l.guest_id)
  )
  insert into private.match_players (event_id, user_id, guest_id, goals)
    select v_event.id, w.user_id, w.guest_id, p.goals
    from jsonb_to_recordset(p_players) as p (id uuid, goals integer) join people w on coalesce(w.user_id, w.guest_id) = p.id
    where not exists (select 1 from private.match_players l where l.event_id = v_event.id and coalesce(l.user_id, l.guest_id) = p.id);
  if (select count(*) from private.match_players where event_id = v_event.id) <> jsonb_array_length(p_players) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;

  perform private.say_match_score(v_event, p_us, p_them, true);
end;
$$;

/* "Confirmar", in one tap: the other team's score is right. It's about the one on the screen, so if they changed it
   meanwhile, it asks to look again. */
create function private.confirm_match_result(p_event_id uuid, p_us integer, p_them integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events := private.lock_match_to_score(p_event_id);
  v_result record;
begin
  select * into v_result from private.match_result(v_event);
  if v_result.state = 'final' and v_result.us = p_us and v_result.them = p_them then
    return;
  elsif v_result.state is not distinct from 'final' or v_result.their_us is distinct from p_us or v_result.their_them is distinct from p_them then
    raise exception 'match_changed' using errcode = 'P0001';
  elsif (select sum(goals) from private.match_players where event_id = v_event.id) > p_us then
    raise exception 'too_many_scorers' using errcode = 'P0001';
  end if;
  perform private.say_match_score(v_event, p_us, p_them, false);
end;
$$;

-- ---------- reading it ----------

/* As in M10, and the result once someone writes it. The other team shows who scored, and never who played. */
create or replace function private.event_matches(p_team_id uuid, p_event_id uuid)
returns table (event_id uuid, match jsonb)
language sql stable security definer set search_path = ''
as $$
  select e.id, jsonb_build_object('opponent', private.opponent_name(e), 'linked', o.id is not null, 'city', t.city, 'captain', p.display_name)
    || case when o.id is null or e.status = 'cancelled' then '{}'::jsonb else jsonb_build_object('going', private.players_going(o.id)) end
    || case when o.id is null or e.status <> 'cancelled' then '{}'::jsonb
      else jsonb_build_object('cancelled_by_opponent', m.cancelled_by_home is distinct from (m.home_team_id is not distinct from e.team_id)) end
    || case when not s.staff or o.id is not null then '{}'::jsonb
      else jsonb_build_object('code', m.code, 'invited', m.invited_team_id, 'declined', m.declined) end
    || case when not s.staff or o.id is null or m.proposal_id is null or m.proposed_starts_at <= now() then '{}'::jsonb
      else jsonb_build_object('change', jsonb_build_object('id', m.proposal_id, 'mine', m.proposed_by_home = (m.home_team_id is not distinct from e.team_id),
        'starts_at', m.proposed_starts_at, 'ends_at', m.proposed_ends_at, 'venue', m.proposed_venue, 'address', m.proposed_address)) end
    || case when r.state is null then '{}'::jsonb
      else jsonb_build_object('result', jsonb_strip_nulls(jsonb_build_object('state', r.state, 'us', r.us, 'them', r.them, 'mine', r.mine,
        'their_us', case when r.state = 'disputed' then r.their_us end, 'their_them', case when r.state = 'disputed' then r.their_them end,
        'closed', r.linked and r.state = 'final', 'counts_at', r.counts_at, 'version', r.version,
        'lineup', case when r.lineup_saved then (
          select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'goals', l.goals) order by l.goals desc, l.name), '[]') from private.match_lineup(e.id) l) end,
        'their_scorers', (
          select jsonb_agg(jsonb_build_object('name', l.name, 'goals', l.goals) order by l.goals desc, l.name) from private.match_lineup(o.id) l where l.goals > 0)))) end
  from public.events e
  join private.matches m on m.id = e.match_id
  cross join lateral (select private.is_staff(e.team_id, (select auth.uid())) as staff) s
  cross join lateral private.match_result(e) r
  left join public.events o on o.match_id = e.match_id and o.id <> e.id
  left join public.teams t on t.id = o.team_id
  left join public.profiles p on p.id = t.captain_id
  where exists (select 1 from public.team_members x where x.team_id = e.team_id and x.user_id = (select auth.uid()))
    and case when p_event_id is null then e.team_id = p_team_id and e.ends_at > now() else e.id = p_event_id end;
$$;

/* "Resultados": the matches a team has played, latest first, its record, and what each member has in them. The record only
   has scores that count. A player's numbers are for this team alone, so they count from the moment its captain writes
   them. When nobody does and the score counts anyway, whoever said "Vou" played. */
create function private.team_results(p_team_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_member(p_team_id, private.require_user());
  return (
    with played as materialized (
      select e.id, e.starts_at, e.ends_at, private.opponent_name(e) as opponent, r.*
      from public.events e cross join lateral private.match_result(e) r
      where e.team_id = p_team_id and e.match_id is not null and e.status = 'scheduled' and e.starts_at <= private.clock()
        and (e.ends_at <= private.clock() or r.state is not null)
    ), numbers as (
      select n.user_id, count(*) as matches, sum(n.goals) as goals
      from (
        select l.user_id, l.goals from played p join private.match_players l on l.event_id = p.id where p.lineup_saved and l.user_id is not null
        union all
        select v.user_id, 0 from played p join public.rsvps v on v.event_id = p.id and v.status = 'going' where p.state = 'final' and not p.lineup_saved
      ) n group by n.user_id
    )
    select jsonb_build_object(
      'record', (select jsonb_build_object('won', count(*) filter (where us > them), 'drawn', count(*) filter (where us = them), 'lost', count(*) filter (where us < them),
          'scored', coalesce(sum(us), 0), 'conceded', coalesce(sum(them), 0)) from played where state = 'final'),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('event_id', id, 'opponent', opponent, 'starts_at', starts_at, 'ends_at', ends_at,
          'state', state, 'us', us, 'them', them, 'mine', mine, 'lineup', lineup_saved) order by starts_at desc), '[]')
        from (select * from played order by starts_at desc limit 100) latest),
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', n.user_id, 'name', p.display_name, 'matches', n.matches, 'goals', n.goals)
          order by n.goals desc, n.matches desc, p.display_name), '[]')
        from numbers n
        join public.team_members m on m.team_id = p_team_id and m.user_id = n.user_id
        join public.profiles p on p.id = n.user_id)));
end;
$$;

-- ---------- "Como ficou?" ----------

/* When a match ends, or at 09:00 if that's late at night: the captain and the admin of each team, unless someone
   already wrote the score. Once per match, however often this runs. */
create function private.queue_result_reminders()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := private.clock();
  v_event public.events;
  v_count integer := 0;
begin
  if private.next_awake(v_now) <> v_now then
    return 0;
  end if;
  for v_event in
    select e.* from public.events e
    where e.match_id is not null and e.status = 'scheduled' and e.ends_at between v_now - interval '24 hours' and v_now
      and not exists (select 1 from private.match_scores s where s.match_id = e.match_id) and not private.event_paused(e.team_id, e.starts_at)
  loop
    v_count := v_count + private.notify(private.staff_to_tell(v_event.team_id), 'result_missing', v_event, v_now, v_event.ends_at + interval '3 days',
      p_about => private.lisbon_day(v_event.ends_at));
  end loop;
  return v_count;
end;
$$;

select cron.schedule('send-notifications', '*/5 * * * *',
  $$ select private.queue_reminders(), private.queue_poll_reminders(), private.queue_expense_reminders(), private.queue_plan_reminders(), private.queue_result_reminders(), private.wake_sender() $$);

-- ---------- the sender ----------

/* As in M10, and an alert about a result isn't sent once someone wrote, changed or answered it. */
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
    where q.notification_id = n.id and n.type = 'match_challenged'
      and not exists (
        select 1 from private.matches m join public.events e on e.match_id = m.id
        where m.id = n.match_id and m.invited_team_id = n.team_id and e.status = 'scheduled' and e.starts_at > v_now)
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
  update public.notifications n set payload = n.payload || private.challenge_payload(n.match_id)
    where n.type = 'match_challenged' and n.id = any (v_ids);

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

create function public.save_match_result(p_event_id uuid, p_us integer, p_them integer, p_players jsonb, p_version text default null) returns void
  language sql set search_path = '' as $$ select private.save_match_result(p_event_id, p_us, p_them, p_players, p_version) $$;
create function public.confirm_match_result(p_event_id uuid, p_us integer, p_them integer) returns void
  language sql set search_path = '' as $$ select private.confirm_match_result(p_event_id, p_us, p_them) $$;
create function public.team_results(p_team_id uuid) returns jsonb
  language sql stable set search_path = '' as $$ select private.team_results(p_team_id) $$;

-- ---------- grants ----------

revoke all on private.match_scores, private.match_players from public, anon, authenticated, service_role;

-- New functions start out callable by everyone (PUBLIC). The ones from before keep the grants they have.
revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function
  private.save_match_result(uuid, integer, integer, jsonb, text), private.confirm_match_result(uuid, integer, integer), private.team_results(uuid),
  public.save_match_result(uuid, integer, integer, jsonb, text), public.confirm_match_result(uuid, integer, integer), public.team_results(uuid)
  to authenticated;
