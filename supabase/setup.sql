create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  status text default 'waiting',
  base_balance int default 1000,
  created_at timestamp with time zone default now()
);

alter table public.rooms
  add column if not exists base_balance int default 1000;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  name text,
  balance int default 1000,
  is_host boolean default false,
  is_active boolean default true,
  joined_at timestamp with time zone default now()
);

create table if not exists public.game_state (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  pot int default 0,
  current_bet int default 0,
  round_status text
);

create table if not exists public.actions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade,
  player_id uuid references public.players(id) on delete cascade,
  type text,
  amount int,
  status text default 'pending',
  created_at timestamp with time zone default now()
);

create index if not exists players_room_id_idx on public.players(room_id);
create index if not exists actions_room_id_idx on public.actions(room_id);
create index if not exists actions_player_id_idx on public.actions(player_id);

alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.game_state enable row level security;
alter table public.actions enable row level security;

-- The "allow all" policies below are the OLD, wide-open setup. They are only applied while the game engine
-- (002_game_engine.sql) is NOT installed, so re-running this file later can never re-open a locked database.
do $legacy$
begin
  if to_regclass('public.player_secrets') is not null then
    raise notice 'Game engine detected: leaving the locked-down permissions in place.';
    return;
  end if;

drop policy if exists "allow all rooms" on public.rooms;
create policy "allow all rooms"
  on public.rooms
  for all
  using (true)
  with check (true);

drop policy if exists "allow all players" on public.players;
create policy "allow all players"
  on public.players
  for all
  using (true)
  with check (true);

drop policy if exists "allow all game_state" on public.game_state;
create policy "allow all game_state"
  on public.game_state
  for all
  using (true)
  with check (true);

drop policy if exists "allow all actions" on public.actions;
create policy "allow all actions"
  on public.actions
  for all
  using (true)
  with check (true);

grant usage on schema public to anon, authenticated;
grant all on table public.rooms to anon, authenticated;
grant all on table public.players to anon, authenticated;
grant all on table public.game_state to anon, authenticated;
grant all on table public.actions to anon, authenticated;
end
$legacy$;

alter table public.rooms replica identity full;
alter table public.players replica identity full;
alter table public.game_state replica identity full;
alter table public.actions replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and to_regclass('public.player_secrets') is null then   -- skipped once the game engine is installed
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
    ) then
      alter publication supabase_realtime add table public.rooms;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'players'
    ) then
      alter publication supabase_realtime add table public.players;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_state'
    ) then
      alter publication supabase_realtime add table public.game_state;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'actions'
    ) then
      alter publication supabase_realtime add table public.actions;
    end if;
  end if;
end $$;
