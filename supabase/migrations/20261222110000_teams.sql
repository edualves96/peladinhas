-- M1: teams, members, invite links and the captain's player score.
--
-- The app only reads these tables. Every change goes through a function that checks who is
-- asking, so nobody can edit the member limit, the trial or someone's role directly.
-- The functions that do the work live in `private`; `public` has thin wrappers the app calls.

-- ---------- tables ----------

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 40),
  city text not null check (char_length(btrim(city)) between 2 and 40),
  admin_id uuid not null,
  captain_id uuid not null,
  max_members smallint not null default 15 check (max_members between 1 and 100),
  trial_ends_at timestamptz not null default now() + interval '15 days',
  subscription_status text not null default 'trial'
    check (subscription_status in ('trial', 'active', 'past_due', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.teams is 'A team: one admin and exactly one captain, who can be the same person. Billing columns are not enforced until v2.';

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
comment on table public.team_members is 'Who is in each team. Guests of a single game never live here.';
create index team_members_user_id_idx on public.team_members (user_id);

-- The admin and the captain are always members. Checked at the end of each transaction, because
-- a new team and its first member need each other.
alter table public.teams
  add constraint teams_admin_is_member foreign key (id, admin_id)
    references public.team_members (team_id, user_id) deferrable initially deferred,
  add constraint teams_captain_is_member foreign key (id, captain_id)
    references public.team_members (team_id, user_id) deferrable initially deferred;
create index teams_admin_idx on public.teams (id, admin_id);
create index teams_captain_idx on public.teams (id, captain_id);

create table public.member_ratings (
  team_id uuid not null,
  user_id uuid not null,
  score smallint not null check (score between 1 and 10),
  rated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, user_id),
  -- Leaving the team also deletes the score.
  foreign key (team_id, user_id) references public.team_members (team_id, user_id) on delete cascade
);
comment on table public.member_ratings is 'The captain''s player score. Its own table because every member can read team_members, but only the captain and admin can read scores.';
create index member_ratings_rated_by_idx on public.member_ratings (rated_by);

create table public.team_invites (
  team_id uuid primary key references public.teams (id) on delete cascade,
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.team_invites is 'The current invite link of each team. Renewing it replaces the code, so the old link stops working.';
create index team_invites_created_by_idx on public.team_invites (created_by);

create trigger teams_set_updated_at
  before update on public.teams
  for each row execute function private.set_updated_at();

-- ---------- the member limit ----------

-- Locks the team first, so two people joining at the same moment can't both take the last place.
create function private.enforce_member_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max smallint;
begin
  select max_members into v_max from public.teams where id = new.team_id for update;
  if (select count(*) from public.team_members where team_id = new.team_id) >= v_max then
    raise exception 'team_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger team_members_enforce_limit
  before insert on public.team_members
  for each row execute function private.enforce_member_limit();

-- ---------- who can see what ----------

-- These return sets of ids, so each policy looks them up once per query, not once per row.
-- They run as the owner, which also stops team_members' policy from calling itself forever.

create function private.my_team_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select team_id from public.team_members where user_id = (select auth.uid());
$$;

create function private.my_staff_team_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.teams
  where admin_id = (select auth.uid()) or captain_id = (select auth.uid());
$$;

create function private.my_teammate_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select distinct other.user_id
  from public.team_members mine
  join public.team_members other on other.team_id = mine.team_id
  where mine.user_id = (select auth.uid());
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.member_ratings enable row level security;
alter table public.team_invites enable row level security;

create policy "teams: members read" on public.teams
  for select to authenticated
  using (id in (select private.my_team_ids()));

create policy "team_members: members read" on public.team_members
  for select to authenticated
  using (team_id in (select private.my_team_ids()));

create policy "team_invites: members read" on public.team_invites
  for select to authenticated
  using (team_id in (select private.my_team_ids()));

create policy "member_ratings: captain and admin read" on public.member_ratings
  for select to authenticated
  using (team_id in (select private.my_staff_team_ids()));

-- Teammates see each other's name and position.
drop policy "profiles: read own" on public.profiles;
create policy "profiles: read own and teammates" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or id in (select private.my_teammate_ids()));

-- ---------- changes ----------

-- Errors carry a short code as their message (team_full, not_admin, …), which the app translates.

create function private.new_invite_code()
returns text
language sql volatile set search_path = ''
as $$
  -- 8 of 32 letters and digits, without 0/O and 1/I. Uses only the fully random bytes of a UUID.
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(u.b, i) & 31) + 1, 1), '')
  from (select uuid_send(gen_random_uuid()) as b) u, unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) as i;
$$;

create function private.require_user()
returns uuid
language plpgsql stable set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

/* Locks the team and returns it, or refuses anyone who isn't its admin. */
create function private.lock_team_as_admin(p_team_id uuid)
returns public.teams
language plpgsql security definer set search_path = ''
as $$
declare
  v_team public.teams;
begin
  select * into v_team from public.teams where id = p_team_id for update;
  if v_team.id is null or v_team.admin_id is distinct from private.require_user() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return v_team;
end;
$$;

create function private.require_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.team_members where team_id = p_team_id and user_id = p_user_id) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
end;
$$;

create function private.create_team(p_name text, p_city text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_team uuid;
begin
  if not exists (select 1 from public.profiles where id = v_user) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  -- Each team has its own free trial, so keep one person from opening them endlessly.
  if (select count(*) from public.teams where admin_id = v_user) >= 5 then
    raise exception 'too_many_teams' using errcode = 'P0001';
  end if;
  insert into public.teams (name, city, admin_id, captain_id)
    values (btrim(p_name), btrim(p_city), v_user, v_user)
    returning id into v_team;
  insert into public.team_members (team_id, user_id) values (v_team, v_user);
  insert into public.team_invites (team_id, code, created_by) values (v_team, private.new_invite_code(), v_user);
  return v_team;
end;
$$;

/* What an invite link shows to someone who isn't in the team yet. No row for an unknown code. */
create function private.invite_preview(p_code text)
returns table (team_id uuid, name text, city text, max_members smallint, members bigint, admin_name text, already_member boolean)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, t.city, t.max_members,
    (select count(*) from public.team_members m where m.team_id = t.id),
    a.display_name,
    exists (select 1 from public.team_members m where m.team_id = t.id and m.user_id = (select auth.uid()))
  from public.team_invites i
  join public.teams t on t.id = i.team_id
  join public.profiles a on a.id = t.admin_id
  where i.code = upper(btrim(p_code)) and (select auth.uid()) is not null;
$$;

create function private.join_team(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_team uuid;
begin
  select team_id into v_team from public.team_invites where code = upper(btrim(p_code));
  if v_team is null then
    raise exception 'invite_not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = v_user) then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  -- Opening the link again is fine, even when the team has filled up since.
  if not exists (select 1 from public.team_members where team_id = v_team and user_id = v_user) then
    insert into public.team_members (team_id, user_id) values (v_team, v_user);
  end if;
  return v_team;
end;
$$;

create function private.renew_invite(p_team_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_team public.teams := private.lock_team_as_admin(p_team_id);
  v_code text := private.new_invite_code();
begin
  insert into public.team_invites (team_id, code, created_by) values (v_team.id, v_code, v_team.admin_id)
    on conflict (team_id) do update
    set code = excluded.code, created_by = excluded.created_by, created_at = now();
  return v_code;
end;
$$;

create function private.set_captain(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_team public.teams := private.lock_team_as_admin(p_team_id);
begin
  perform private.require_member(v_team.id, p_user_id);
  update public.teams set captain_id = p_user_id where id = v_team.id;
end;
$$;

create function private.transfer_admin(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_team public.teams := private.lock_team_as_admin(p_team_id);
begin
  perform private.require_member(v_team.id, p_user_id);
  update public.teams set admin_id = p_user_id where id = v_team.id;
end;
$$;

create function private.remove_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_team public.teams := private.lock_team_as_admin(p_team_id);
begin
  if p_user_id = v_team.admin_id then
    raise exception 'admin_must_hand_over' using errcode = 'P0001';
  end if;
  perform private.require_member(v_team.id, p_user_id);
  -- There is always exactly one captain: the admin takes over.
  if p_user_id = v_team.captain_id then
    update public.teams set captain_id = v_team.admin_id where id = v_team.id;
  end if;
  delete from public.team_members where team_id = v_team.id and user_id = p_user_id;
end;
$$;

/* The admin has to hand over first, unless nobody else is left: then the team goes too. */
create function private.leave_team(p_team_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_team public.teams;
begin
  perform private.require_member(p_team_id, v_user);
  select * into v_team from public.teams where id = p_team_id for update;
  if v_user = v_team.admin_id then
    if exists (select 1 from public.team_members where team_id = p_team_id and user_id <> v_user) then
      raise exception 'admin_must_hand_over' using errcode = 'P0001';
    end if;
    delete from public.teams where id = p_team_id;
    return;
  end if;
  if v_user = v_team.captain_id then
    update public.teams set captain_id = v_team.admin_id where id = p_team_id;
  end if;
  delete from public.team_members where team_id = p_team_id and user_id = v_user;
end;
$$;

/* Only the captain gives scores. An admin who isn't the captain can read them, not change them. */
create function private.set_rating(p_team_id uuid, p_user_id uuid, p_score integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  if not exists (select 1 from public.teams where id = p_team_id and captain_id = v_user) then
    raise exception 'not_captain' using errcode = '42501';
  end if;
  perform private.require_member(p_team_id, p_user_id);
  insert into public.member_ratings (team_id, user_id, score, rated_by)
    values (p_team_id, p_user_id, p_score, v_user)
    on conflict (team_id, user_id) do update
    set score = excluded.score, rated_by = excluded.rated_by, updated_at = now();
end;
$$;

-- ---------- what the app can call ----------

create function public.create_team(p_name text, p_city text) returns uuid
  language sql set search_path = '' as $$ select private.create_team(p_name, p_city) $$;
create function public.invite_preview(p_code text)
  returns table (team_id uuid, name text, city text, max_members smallint, members bigint, admin_name text, already_member boolean)
  language sql stable set search_path = '' as $$ select * from private.invite_preview(p_code) $$;
create function public.join_team(p_code text) returns uuid
  language sql set search_path = '' as $$ select private.join_team(p_code) $$;
create function public.renew_invite(p_team_id uuid) returns text
  language sql set search_path = '' as $$ select private.renew_invite(p_team_id) $$;
create function public.set_captain(p_team_id uuid, p_user_id uuid) returns void
  language sql set search_path = '' as $$ select private.set_captain(p_team_id, p_user_id) $$;
create function public.transfer_admin(p_team_id uuid, p_user_id uuid) returns void
  language sql set search_path = '' as $$ select private.transfer_admin(p_team_id, p_user_id) $$;
create function public.remove_member(p_team_id uuid, p_user_id uuid) returns void
  language sql set search_path = '' as $$ select private.remove_member(p_team_id, p_user_id) $$;
create function public.leave_team(p_team_id uuid) returns void
  language sql set search_path = '' as $$ select private.leave_team(p_team_id) $$;
create function public.set_rating(p_team_id uuid, p_user_id uuid, p_score integer) returns void
  language sql set search_path = '' as $$ select private.set_rating(p_team_id, p_user_id, p_score) $$;

-- ---------- grants ----------

revoke all on public.teams, public.team_members, public.member_ratings, public.team_invites
  from anon, authenticated, service_role;
grant select on public.teams, public.team_members, public.member_ratings, public.team_invites to authenticated;
grant select, insert, update, delete
  on public.teams, public.team_members, public.member_ratings, public.team_invites to service_role;

-- Postgres lets everyone (PUBLIC) call a new function, and default privileges set per schema can't
-- undo that. So every migration that adds functions has to take it back, then grant what's needed.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema private to authenticated;
grant execute on function
  private.my_team_ids(), private.my_staff_team_ids(), private.my_teammate_ids(),
  private.create_team(text, text), private.invite_preview(text), private.join_team(text),
  private.renew_invite(uuid), private.set_captain(uuid, uuid), private.transfer_admin(uuid, uuid),
  private.remove_member(uuid, uuid), private.leave_team(uuid), private.set_rating(uuid, uuid, integer)
  to authenticated;
grant execute on function
  public.create_team(text, text), public.invite_preview(text), public.join_team(text),
  public.renew_invite(uuid), public.set_captain(uuid, uuid), public.transfer_admin(uuid, uuid),
  public.remove_member(uuid, uuid), public.leave_team(uuid), public.set_rating(uuid, uuid, integer)
  to authenticated;
