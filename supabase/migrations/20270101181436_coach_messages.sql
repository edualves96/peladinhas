-- M21 — The Coach in the Painel: what was asked and answered, what it cost, and its switch. See docs/COACH.md.
-- What people write is only kept if they were told so first. Whoever said yes to The Coach before this was told the
-- opposite, so nothing of theirs is kept until they've seen the new first screen.
--
-- The functions that change take the same arguments as before, plus new ones with a default. So the app and the function
-- that are online now keep working until their turn comes.

-- ---------- tables ----------

/* When they were told that the conversations are kept for 30 days and who can read them. Null: never, so nothing is kept. */
alter table private.coach_people add column knows_kept_at timestamptz;

/* How many messages each month had. It's a number only, so it outlives the messages and the accounts. */
alter table private.coach_months add column messages integer not null default 0 check (messages >= 0);
update private.coach_months m set messages = coalesce((select sum(d.messages) from private.coach_days d where date_trunc('month', d.day)::date = m.month), 0);

/* One line for each message and its answer. It has whose it is so that it goes away with the account. The Painel never shows who. */
create table private.coach_messages (
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The same for everything said until they start over. The app makes it up.
  chat uuid not null,
  at timestamptz not null,
  question text not null,
  answer text not null default '',
  -- What was on the card, without ids.
  card jsonb,
  -- refused: the AI's own safety checks said no. failed: no answer got to the person.
  result text not null check (result in ('answered', 'refused', 'failed')),
  cost bigint not null check (cost >= 0)
);
create index coach_messages_at_idx on private.coach_messages (at desc);
create index coach_messages_user_idx on private.coach_messages (user_id, chat);
alter table private.coach_messages enable row level security;
revoke all on private.coach_messages from public, anon, authenticated, service_role;

/* 29 days, because it runs once a day: nothing gets to be older than the 30 people are told. */
select cron.schedule('clean-coach-messages', '45 3 * * *', $$ delete from private.coach_messages where at < now() - interval '29 days' $$);

alter table private.manager_log drop constraint manager_log_action_check;
alter table private.manager_log add constraint manager_log_action_check check (action in ('activated', 'freed', 'ended', 'refunded', 'dismissed', 'manager_added', 'manager_removed',
  'tournament_activated', 'tournament_more', 'tournament_refunded', 'tournament_dismissed', 'tournament_stopped', 'tournament_resumed',
  'external_added', 'external_changed', 'external_removed', 'coach_everyone', 'coach_gestores', 'coach_off'));

-- ---------- the person ----------

/* `accepted` still means what it meant, for apps from before this. The new one asks again until `knows_kept` is true too. */
create or replace function private.coach_status()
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
      'knows_kept', exists (select 1 from private.coach_people p where p.user_id = v_user and p.knows_kept_at is not null),
      'left', greatest(c.daily_messages - coalesce((select d.messages from private.coach_days d where d.user_id = v_user and d.day = v_today), 0), 0))
    from private.coach c);
end;
$$;

drop function public.accept_coach(boolean);
drop function private.accept_coach(boolean);

/* The first time: they know it's an AI, and say they're 18 or older. p_knows_kept: the screen they said it on also told them it's kept. */
create function private.accept_coach(p_adult boolean, p_knows_kept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_now timestamptz := private.clock();
begin
  if not private.coach_is_on(v_user) then
    raise exception 'coach_off' using errcode = 'P0001';
  end if;
  if p_adult is distinct from true then
    raise exception 'adults_only' using errcode = 'P0001';
  end if;
  insert into private.coach_people as p (user_id, accepted_at, knows_kept_at) values (v_user, v_now, case when p_knows_kept then v_now end)
    on conflict (user_id) do update set knows_kept_at = coalesce(p.knows_kept_at, excluded.knows_kept_at);
end;
$$;

-- ---------- the function, with its secret key ----------

/* Takes one of today's messages and sets aside the most it could cost. Returns what's needed to settle it, and how many are left. */
create or replace function private.start_coach_message(p_user_id uuid, p_reserve bigint)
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
  update private.coach_months set spent = spent + p_reserve, messages = messages + 1 where month = v_month and spent + p_reserve <= v_coach.month_limit;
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

drop function public.finish_coach_message(uuid, bigint);
drop function private.finish_coach_message(uuid, bigint);

/* What it really cost takes the place of what was set aside. Zero means the AI was never reached: the message goes back to the person.
   Null means nobody knows, and then what was set aside is what it cost. With a question, it also keeps what was said, if they'd been told before asking. */
create function private.finish_coach_message(p_id uuid, p_cost bigint, p_chat uuid, p_question text, p_answer text, p_card jsonb, p_result text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_open private.coach_open;
  v_cost bigint;
begin
  if p_cost < 0 then
    raise exception 'bad_cost' using errcode = '23514';
  end if;
  delete from private.coach_open where id = p_id returning * into v_open;
  if v_open.id is null then
    return;
  end if;
  v_cost := coalesce(p_cost, v_open.reserved);
  -- The day before the month, as above, so that two messages never wait for each other.
  if v_cost = 0 then
    update private.coach_days set messages = messages - 1 where user_id = v_open.user_id and day = v_open.day and messages > 0;
  end if;
  update private.coach_months set spent = greatest(spent - v_open.reserved + v_cost, 0), messages = greatest(messages - (v_cost = 0)::int, 0) where month = date_trunc('month', v_open.day)::date;
  if p_question is not null and exists (select 1 from private.coach_people where user_id = v_open.user_id and knows_kept_at <= v_open.at) then
    -- Cut, and not refused: something too long must never stop the cost from being written down.
    insert into private.coach_messages (id, user_id, chat, at, question, answer, card, result, cost)
      values (v_open.id, v_open.user_id, coalesce(p_chat, v_open.id), v_open.at, left(p_question, 500), left(coalesce(p_answer, ''), 8000), p_card, coalesce(p_result, 'answered'), v_cost);
  end if;
end;
$$;

-- ---------- the Painel ----------

/* The switch, and what each month cost. */
create function private.manager_coach()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', private.lisbon_today())::date;
begin
  perform private.require_manager();
  return (select jsonb_build_object('state', c.state, 'month_limit', c.month_limit, 'daily_messages', c.daily_messages, 'month', v_month,
      'people', (select count(distinct d.user_id) from private.coach_days d where d.day >= v_month and d.messages > 0),
      'months', (select coalesce(jsonb_agg(jsonb_build_object('month', m.month, 'spent', m.spent, 'messages', m.messages) order by m.month desc), '[]')
        from (select * from private.coach_months order by month desc limit 12) m))
    from private.coach c);
end;
$$;

/* Twenty conversations, the latest first. p_before: the last message of the oldest one already on screen. Nothing here says who wrote. */
create function private.manager_coach_chats(p_before timestamptz)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_manager();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.first, 'last_at', c.last_at, 'cost', c.cost, 'messages', c.messages) order by c.last_at desc), '[]')
    from (select max(m.at) last_at, sum(m.cost) cost, (array_agg(m.id order by m.at, m.id))[1] as first,
        jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'question', m.question, 'answer', m.answer, 'card', m.card, 'result', m.result, 'cost', m.cost) order by m.at, m.id) messages
      from private.coach_messages m group by m.user_id, m.chat having p_before is null or max(m.at) < p_before order by max(m.at) desc limit 20) c);
end;
$$;

/* Takes effect with the next message, and the button goes away from each app within a minute or so of being used. */
create function private.set_coach_state(p_state text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
begin
  if p_state is null or p_state not in ('off', 'gestores', 'everyone') then
    raise exception 'bad_state' using errcode = '23514';
  end if;
  update private.coach set state = p_state where state <> p_state;
  -- Twice is the same as once.
  if found then
    insert into private.manager_log (at, manager_id, manager_name, action) select private.clock(), p.id, p.display_name, 'coach_' || p_state from public.profiles p where p.id = v_manager;
  end if;
end;
$$;

-- ---------- what the app and the function call ----------

create function public.accept_coach(p_adult boolean, p_knows_kept boolean default false) returns void
  language sql set search_path = '' as $$ select private.accept_coach(p_adult, p_knows_kept) $$;
create function public.finish_coach_message(p_id uuid, p_cost bigint default null, p_chat uuid default null, p_question text default null, p_answer text default null, p_card jsonb default null, p_result text default null) returns void
  language sql set search_path = '' as $$ select private.finish_coach_message(p_id, p_cost, p_chat, p_question, p_answer, p_card, p_result) $$;
create function public.manager_coach() returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_coach() $$;
create function public.manager_coach_chats(p_before timestamptz default null) returns jsonb
  language sql stable set search_path = '' as $$ select private.manager_coach_chats(p_before) $$;
create function public.set_coach_state(p_state text) returns void
  language sql set search_path = '' as $$ select private.set_coach_state(p_state) $$;

-- ---------- grants ----------

-- New functions start out callable by everyone (PUBLIC). Only these are new, so the three that are open to visitors stay as they are.
revoke execute on function
  private.accept_coach(boolean, boolean), private.finish_coach_message(uuid, bigint, uuid, text, text, jsonb, text),
  private.manager_coach(), private.manager_coach_chats(timestamptz), private.set_coach_state(text),
  public.accept_coach(boolean, boolean), public.finish_coach_message(uuid, bigint, uuid, text, text, jsonb, text),
  public.manager_coach(), public.manager_coach_chats(timestamptz), public.set_coach_state(text)
  from public, anon, authenticated;

grant execute on function
  private.accept_coach(boolean, boolean), private.manager_coach(), private.manager_coach_chats(timestamptz), private.set_coach_state(text),
  public.accept_coach(boolean, boolean), public.manager_coach(), public.manager_coach_chats(timestamptz), public.set_coach_state(text)
  to authenticated;

-- Only the function, with its secret key.
grant execute on function
  private.finish_coach_message(uuid, bigint, uuid, text, text, jsonb, text), public.finish_coach_message(uuid, bigint, uuid, text, text, jsonb, text)
  to service_role;
