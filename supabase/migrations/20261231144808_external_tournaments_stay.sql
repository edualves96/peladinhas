-- M18 — Torneios externos stay in the list until a Gestor takes them out, also after they're over (asked for by the owner).
-- See docs/TOURNAMENTS.md. Both keep who may call them.

/* The ones that aren't over, the soonest first, and then the ones that are, the latest first. For anyone with an account. */
create or replace function private.external_tournaments()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.lisbon_today();
begin
  perform private.require_user();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'place', x.place, 'first_day', x.first_day, 'last_day', x.last_day, 'link', x.link, 'info', x.info) order by x.place_in_list), '[]')
    from (select e.*, row_number() over (order by e.last_day < v_today, case when e.last_day < v_today then v_today - e.last_day else e.first_day - v_today end, e.last_day, e.name, e.id) as place_in_list
      from private.external_tournaments e order by place_in_list limit 500) x);
end;
$$;

/* Adds one, or changes it. p_new is what tells them apart: changing one that someone else has just removed doesn't bring it back. */
create or replace function private.save_external_tournament(p_id uuid, p_new boolean, p_name text, p_place text, p_first_day date, p_last_day date, p_link text, p_info text)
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
  -- One that's over can be corrected, because it's still in the list. It can't be added: that would be a wrong day.
  if p_first_day is null or v_last not between p_first_day and p_first_day + 366 or p_first_day > v_today + 366 or (v_old.id is null and v_last < v_today) then
    raise exception 'bad_days' using errcode = 'P0001';
  end if;
  if v_old.id is null then
    insert into private.external_tournaments (id, name, place, first_day, last_day, link, info, created_at)
      values (p_id, btrim(p_name), btrim(p_place), p_first_day, v_last, v_link, v_info, private.clock());
    perform private.write_external_log(v_manager, 'external_added', btrim(p_name));
  elsif (v_old.name, v_old.place, v_old.first_day, v_old.last_day, v_old.link, v_old.info) is distinct from (btrim(p_name), btrim(p_place), p_first_day, v_last, v_link, v_info) then
    update private.external_tournaments set name = btrim(p_name), place = btrim(p_place), first_day = p_first_day, last_day = v_last, link = v_link, info = v_info where id = p_id;
    perform private.write_external_log(v_manager, 'external_changed', btrim(p_name));
  end if;
end;
$$;
