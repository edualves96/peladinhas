-- M0: player profiles.
-- One row per auth user, created by the app on first login (name + position).
-- Teammates will be able to read each other's profiles from M1 (team membership policy).

create schema if not exists private;

-- Keeps updated_at honest without trusting the client.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 40),
  position text check (position in ('gk', 'def', 'mid', 'fwd')),
  locale text not null default 'pt-PT' check (locale in ('pt-PT', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Player profile: name and preferred position. One per auth user.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;

-- Logged-out visitors get nothing.
revoke all on public.profiles from anon;

create policy "profiles: read own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: create own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
