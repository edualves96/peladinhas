-- Players can pick a football position, a futsal position, or anything except goalkeeper.
-- gk is shared by both games; def/mid/fwd are football; fixo/ala/pivo are futsal.
alter table public.profiles drop constraint profiles_position_check;
alter table public.profiles add constraint profiles_position_check
  check (position in ('gk', 'def', 'mid', 'fwd', 'fixo', 'ala', 'pivo', 'any'));
