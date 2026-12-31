-- M18 — Torneios externos: tournaments played outside 5aside, written by the Gestores for everyone to know about.
-- See docs/TOURNAMENTS.md. Only information: nobody enters here, and nothing in the app hangs from it.

-- ---------- tables ----------

create table private.external_tournaments (
  -- Made in the app, so that sending it twice counts once.
  id uuid primary key,
  name text not null check (length(name) between 3 and 80),
  -- The pavilion and the town, in one line.
  place text not null check (length(place) between 2 and 120),
  first_day date not null,
  last_day date not null,
  -- Everyone can tap it, so it can only be a web address, whatever the app sends.
  link text check (length(link) <= 500 and link ~* '^https?://[^[:space:]]+$'),
  info text not null default '' check (length(info) <= 500),
  created_at timestamptz not null,
  check (last_day between first_day and first_day + 366)
);
create index external_tournaments_day_idx on private.external_tournaments (last_day);
alter table private.external_tournaments enable row level security;
revoke all on private.external_tournaments from public, anon, authenticated, service_role;

/* What a Gestor writes here goes to the same record as the rest. tournament_id stays null: it's only for the app's own. */
alter table private.manager_log
  drop constraint manager_log_action_check,
  add constraint manager_log_action_check check (action in ('activated', 'freed', 'ended', 'refunded', 'dismissed', 'manager_added', 'manager_removed',
    'tournament_activated', 'tournament_more', 'tournament_refunded', 'tournament_dismissed', 'tournament_stopped', 'tournament_resumed',
    'external_added', 'external_changed', 'external_removed'));

-- ---------- everyone ----------

/* The ones that aren't over, the soonest first. For anyone with an account. */
create function private.external_tournaments()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_user();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'place', x.place, 'first_day', x.first_day, 'last_day', x.last_day, 'link', x.link, 'info', x.info)
      order by x.first_day, x.last_day, x.name, x.id), '[]')
    from (select * from private.external_tournaments where last_day >= private.lisbon_today() order by first_day, last_day, name, id limit 100) x);
end;
$$;

-- ---------- the Gestores ----------

create function private.write_external_log(p_manager uuid, p_action text, p_name text)
returns void
language sql security definer set search_path = ''
as $$
  insert into private.manager_log (id, at, manager_id, manager_name, action, tournament_name)
    select gen_random_uuid(), private.clock(), p.id, p.display_name, p_action, p_name from public.profiles p where p.id = p_manager;
$$;

/* Adds one, or changes it. p_new is what tells them apart: changing one that someone else has just removed doesn't bring it back. */
create function private.save_external_tournament(p_id uuid, p_new boolean, p_name text, p_place text, p_first_day date, p_last_day date, p_link text, p_info text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_today date := private.lisbon_today();
  v_last date := coalesce(p_last_day, p_first_day);
  v_link text := nullif(btrim(p_link), '');
  v_info text := coalesce(btrim(p_info), '');
  v_old private.external_tournaments;
begin
  select * into v_old from private.external_tournaments where id = p_id for update;
  if v_old.id is null and p_new is not true then
    raise exception 'external_not_found' using errcode = 'P0001';
  end if;
  -- One that has begun can still be added or corrected. One that's over can't: nobody would see it.
  if p_first_day is null or v_last not between greatest(p_first_day, v_today) and p_first_day + 366 or p_first_day > v_today + 366 then
    raise exception 'bad_days' using errcode = 'P0001';
  end if;
  if v_old.id is null then
    -- A good moment to forget the ones that were over a month ago: nothing shows them.
    delete from private.external_tournaments where last_day < v_today - 30;
    insert into private.external_tournaments (id, name, place, first_day, last_day, link, info, created_at)
      values (p_id, btrim(p_name), btrim(p_place), p_first_day, v_last, v_link, v_info, private.clock());
    perform private.write_external_log(v_manager, 'external_added', btrim(p_name));
  elsif (v_old.name, v_old.place, v_old.first_day, v_old.last_day, v_old.link, v_old.info) is distinct from (btrim(p_name), btrim(p_place), p_first_day, v_last, v_link, v_info) then
    update private.external_tournaments set name = btrim(p_name), place = btrim(p_place), first_day = p_first_day, last_day = v_last, link = v_link, info = v_info where id = p_id;
    perform private.write_external_log(v_manager, 'external_changed', btrim(p_name));
  end if;
end;
$$;

/* Twice is the same as once. */
create function private.remove_external_tournament(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_manager uuid := private.require_manager();
  v_name text;
begin
  delete from private.external_tournaments where id = p_id returning name into v_name;
  if v_name is not null then
    perform private.write_external_log(v_manager, 'external_removed', v_name);
  end if;
end;
$$;

-- ---------- what the app calls ----------

create function public.external_tournaments() returns jsonb
  language sql stable set search_path = '' as $$ select private.external_tournaments() $$;
create function public.save_external_tournament(p_id uuid, p_new boolean, p_name text, p_place text, p_first_day date, p_last_day date default null, p_link text default null, p_info text default null) returns void
  language sql set search_path = '' as $$ select private.save_external_tournament(p_id, p_new, p_name, p_place, p_first_day, p_last_day, p_link, p_info) $$;
create function public.remove_external_tournament(p_id uuid) returns void
  language sql set search_path = '' as $$ select private.remove_external_tournament(p_id) $$;

-- ---------- grants ----------

-- New functions start out callable by everyone (PUBLIC). Only these are new, so the three that are open to visitors stay as they are.
revoke execute on function
  private.external_tournaments(), private.write_external_log(uuid, text, text),
  private.save_external_tournament(uuid, boolean, text, text, date, date, text, text), private.remove_external_tournament(uuid),
  public.external_tournaments(), public.save_external_tournament(uuid, boolean, text, text, date, date, text, text), public.remove_external_tournament(uuid)
  from public, anon;

grant execute on function
  private.external_tournaments(),
  private.save_external_tournament(uuid, boolean, text, text, date, date, text, text), private.remove_external_tournament(uuid),
  public.external_tournaments(), public.save_external_tournament(uuid, boolean, text, text, date, date, text, text), public.remove_external_tournament(uuid)
  to authenticated;
