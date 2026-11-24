-- =====================================================================================
-- Stackora game engine (run AFTER setup.sql; safe to run more than once)
--
-- What this adds
--   * Shared table state: pot, street, dealer, blinds, whose turn, current bet.
--   * Turn-based betting (fold / check / call / raise-to / all-in) with min-raise rules.
--   * A host approval queue (or auto-approve), side pots, split pots, run-outs.
--   * Private per-player tokens, so only the host can approve actions or award pots and only
--     a player can act for themselves. The tables are no longer writable from the browser:
--     every change goes through the functions below.
--
-- Chips are conserved: sum(players.balance) + sum(players.committed) only changes through
-- adjust_balance (host top-ups) or players joining / leaving.
-- =====================================================================================

-- ------------------------------------------------------------------ 1. columns ------
alter table public.rooms
  add column if not exists small_blind int not null default 10,
  add column if not exists big_blind int not null default 20,
  add column if not exists require_approval boolean not null default true;

alter table public.players
  add column if not exists seat int,
  add column if not exists status text not null default 'waiting',
  add column if not exists bet int not null default 0,
  add column if not exists committed int not null default 0,
  add column if not exists acted boolean not null default false;

update public.players p
   set seat = s.rn
  from (select id, row_number() over (partition by room_id order by joined_at, id) as rn from public.players) s
 where p.id = s.id and p.seat is null;

alter table public.game_state
  add column if not exists hand_no int not null default 0,
  add column if not exists stage text not null default 'lobby',
  add column if not exists dealer_id uuid references public.players(id) on delete set null,
  add column if not exists sb_id uuid references public.players(id) on delete set null,
  add column if not exists bb_id uuid references public.players(id) on delete set null,
  add column if not exists turn_id uuid references public.players(id) on delete set null,
  add column if not exists last_raise int not null default 0,
  add column if not exists street_done boolean not null default false,
  add column if not exists betting_closed boolean not null default false,
  add column if not exists uncontested boolean not null default false,
  add column if not exists hand_big_blind int not null default 0,
  add column if not exists updated_at timestamptz not null default now();

alter table public.actions
  add column if not exists hand_no int;

create table if not exists public.game_log (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  hand_no int not null default 0,
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists game_log_room_idx on public.game_log(room_id, id desc);

create table if not exists public.player_secrets (
  player_id uuid primary key references public.players(id) on delete cascade,
  token uuid not null default gen_random_uuid()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'players_status_check') then
    alter table public.players add constraint players_status_check
      check (status in ('waiting', 'active', 'folded', 'all_in', 'out', 'left'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'players_chips_check') then
    alter table public.players add constraint players_chips_check
      check (balance >= 0 and bet >= 0 and committed >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rooms_status_check') then
    alter table public.rooms add constraint rooms_status_check
      check (status in ('waiting', 'playing', 'ended', 'test'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rooms_blinds_check') then
    alter table public.rooms add constraint rooms_blinds_check
      check (small_blind >= 1 and big_blind >= small_blind);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'actions_status_check') then
    alter table public.actions add constraint actions_status_check
      check (status in ('pending', 'approved', 'rejected', 'cancelled'));
  end if;
end $$;

-- chip columns must never be NULL (a NULL balance can't be repaired and breaks every comparison)
update public.rooms set base_balance = 1000 where base_balance is null;
update public.players set balance = 0 where balance is null;
alter table public.rooms alter column base_balance set not null;
alter table public.players alter column balance set not null;

-- rooms that existed before the engine: give them a game_state row and a clean lobby
insert into public.game_state (room_id) select id from public.rooms on conflict (room_id) do nothing;
update public.rooms r set status = 'waiting'
 where r.status = 'playing'
   and not exists (select 1 from public.game_state g where g.room_id = r.id and g.hand_no > 0);

-- ------------------------------------------------------------------ 2. lock down -----
-- Reads and writes now go through the functions below (they run as the table owner).
drop policy if exists "allow all rooms" on public.rooms;
drop policy if exists "allow all players" on public.players;
drop policy if exists "allow all game_state" on public.game_state;
drop policy if exists "allow all actions" on public.actions;

alter table public.game_log enable row level security;
alter table public.player_secrets enable row level security;

revoke all on table public.rooms, public.players, public.game_state, public.actions,
                    public.game_log, public.player_secrets from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- The app no longer listens to row changes (it uses broadcast pings), so stop publishing rows.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['rooms', 'players', 'game_state', 'actions'] loop
      if exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime drop table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ------------------------------------------------------------------ 3. helpers -------
create or replace function public._notify(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update game_state set updated_at = now() where room_id = p_room;
  -- Tell connected phones to refresh. Never let a missing/old Realtime break a game action.
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    begin
      perform realtime.send('{}'::jsonb, 'changed', 'room:' || p_room::text, false);
    exception when others then
      null;
    end;
  end if;
end $$;

create or replace function public._log(p_room uuid, p_message text)
returns void language sql security definer set search_path = public as $$
  insert into game_log (room_id, hand_no, message)
  select p_room, coalesce((select hand_no from game_state where room_id = p_room), 0), p_message;
$$;

create or replace function public._lock(p_room uuid)
returns public.game_state language plpgsql security definer set search_path = public as $$
declare g game_state;
begin
  select * into g from game_state where room_id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  return g;
end $$;

create or replace function public._auth(p_room uuid, p_player uuid, p_token uuid, p_need_host boolean default false)
returns public.players language plpgsql security definer set search_path = public as $$
declare v players;
begin
  select p.* into v
    from players p join player_secrets s on s.player_id = p.id
   where p.id = p_player and p.room_id = p_room and s.token = p_token;
  if not found or v.status = 'left' then raise exception 'unauthorized'; end if;
  if p_need_host and not v.is_host then raise exception 'host_only'; end if;
  return v;
end $$;

-- the player sitting after p_seat (wrapping around) among the given statuses
create or replace function public._seat_after(p_room uuid, p_seat int, p_statuses text[])
returns uuid language sql stable security definer set search_path = public as $$
  select id from players
   where room_id = p_room and status = any (p_statuses)
   order by (seat > coalesce(p_seat, 0)) desc, seat asc
   limit 1;
$$;

create or replace function public._pot_sync(p_room uuid)
returns void language sql security definer set search_path = public as $$
  update game_state
     set pot = coalesce((select sum(committed) from players where room_id = p_room), 0)
   where room_id = p_room;
$$;

create or replace function public._cancel_pending(p_room uuid)
returns void language sql security definer set search_path = public as $$
  update actions set status = 'cancelled' where room_id = p_room and status = 'pending';
$$;

-- Decide who acts next (or that the betting round is over). p_after_seat = where to start looking.
create or replace function public._refresh_street(p_room uuid, p_after_seat int)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  n_live int;
  n_active int;
  v_turn uuid;
begin
  select * into g from game_state where room_id = p_room;
  select count(*) filter (where status in ('active', 'all_in')),
         count(*) filter (where status = 'active')
    into n_live, n_active
    from players where room_id = p_room;

  if n_live <= 1 then
    update game_state set turn_id = null, street_done = true, betting_closed = true where room_id = p_room;
    return;
  end if;

  select id into v_turn from players
   where room_id = p_room and status = 'active'
     and (acted = false or bet < g.current_bet)
     -- a lone player with chips left has nobody to bet against once they have matched the bet
     and not (n_active = 1 and bet >= g.current_bet)
   order by (seat > coalesce(p_after_seat, 0)) desc, seat asc
   limit 1;

  if v_turn is null then
    update game_state set turn_id = null, street_done = true, betting_closed = (n_active <= 1) where room_id = p_room;
  else
    update game_state set turn_id = v_turn, street_done = false, betting_closed = false where room_id = p_room;
  end if;
end $$;

-- Side pots from what each player has put in this hand. Folded players' chips stay in the pots they
-- paid into but they can't win them.
create or replace function public._compute_pots(p_room uuid)
returns table (idx int, amount int, eligible uuid[])
language plpgsql stable security definer set search_path = public as $$
declare
  lv int[];
  prev int := 0;
  lvl int;
  amt int;
  elig uuid[];
  i int := 0;
  assigned int := 0;
  total int;
  result jsonb := '[]'::jsonb;
  n int;
begin
  select array_agg(distinct committed order by committed) into lv
    from players where room_id = p_room and status in ('active', 'all_in') and committed > 0;
  if lv is null then return; end if;

  foreach lvl in array lv loop
    select coalesce(sum(least(committed, lvl) - least(committed, prev)), 0) into amt
      from players where room_id = p_room;
    select array_agg(id order by seat) into elig
      from players where room_id = p_room and status in ('active', 'all_in') and committed >= lvl;
    result := result || jsonb_build_object('idx', i, 'amount', amt, 'eligible', to_jsonb(elig));
    i := i + 1;
    prev := lvl;
    assigned := assigned + amt;
  end loop;

  -- chips above the highest remaining player's level (e.g. someone bet big then left): top pot
  select coalesce(sum(committed), 0) into total from players where room_id = p_room;
  n := jsonb_array_length(result);
  if total > assigned and n > 0 then
    result := jsonb_set(result, array[(n - 1)::text, 'amount'],
                        to_jsonb(((result -> (n - 1) ->> 'amount')::int) + (total - assigned)));
  end if;

  return query
    select (e ->> 'idx')::int,
           (e ->> 'amount')::int,
           array(select jsonb_array_elements_text(e -> 'eligible')::uuid)
      from jsonb_array_elements(result) e;
end $$;

create or replace function public._post_blind(p_player uuid, p_amount int)
returns void language sql security definer set search_path = public as $$
  update players
     set balance = balance - least(p_amount, balance),
         bet = least(p_amount, balance),
         committed = least(p_amount, balance),
         status = case when balance - least(p_amount, balance) = 0 then 'all_in' else status end
   where id = p_player;
$$;

-- Everybody else folded: the last player takes the pot.
create or replace function public._finish_uncontested(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  v_winner players;
begin
  select * into g from game_state where room_id = p_room;
  select * into v_winner from players where room_id = p_room and status in ('active', 'all_in') limit 1;
  update players set balance = balance + g.pot where id = v_winner.id;
  perform _log(p_room, v_winner.name || ' wins ' || g.pot || ' (everyone else folded)');
  update players set bet = 0, committed = 0, acted = false where room_id = p_room;
  update game_state
     set stage = 'between', pot = 0, current_bet = 0, turn_id = null, street_done = true,
         betting_closed = true, uncontested = true
   where room_id = p_room;
  perform _cancel_pending(p_room);
end $$;

create or replace function public._begin_hand(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
  n int;
  d_seat int;
  v_dealer uuid;
  v_sb uuid;
  v_bb uuid;
  bb_seat int;
  v_dealer_name text;
begin
  select * into g from _lock(p_room);
  select * into r from rooms where id = p_room;
  if r.status <> 'playing' then raise exception 'game_not_running'; end if;

  update players
     set status = case when status = 'left' then 'left' when balance > 0 then 'active' else 'out' end,
         bet = 0, committed = 0, acted = false
   where room_id = p_room;

  select count(*) into n from players where room_id = p_room and status = 'active';
  if n < 2 then raise exception 'not_enough_players'; end if;

  select seat into d_seat from players where id = g.dealer_id;
  v_dealer := _seat_after(p_room, d_seat, array['active']);
  select seat into d_seat from players where id = v_dealer;

  if n = 2 then
    v_sb := v_dealer;                                   -- heads-up: the dealer posts the small blind
    v_bb := _seat_after(p_room, d_seat, array['active']);
  else
    v_sb := _seat_after(p_room, d_seat, array['active']);
    v_bb := _seat_after(p_room, (select seat from players where id = v_sb), array['active']);
  end if;

  perform _post_blind(v_sb, r.small_blind);
  perform _post_blind(v_bb, r.big_blind);

  update game_state
     set hand_no = hand_no + 1, stage = 'preflop', dealer_id = v_dealer, sb_id = v_sb, bb_id = v_bb,
         current_bet = (select coalesce(max(bet), 0) from players where room_id = p_room),
         last_raise = r.big_blind, hand_big_blind = r.big_blind, street_done = false, betting_closed = false,
         uncontested = false, turn_id = null
   where room_id = p_room;
  perform _pot_sync(p_room);
  perform _cancel_pending(p_room);

  select name into v_dealer_name from players where id = v_dealer;
  perform _log(p_room, 'Hand ' || (g.hand_no + 1) || ': ' || v_dealer_name || ' deals. Blinds '
                       || r.small_blind || '/' || r.big_blind);

  select seat into bb_seat from players where id = v_bb;
  perform _refresh_street(p_room, bb_seat);                -- first to act: left of the big blind

  select * into g from game_state where room_id = p_room;
  if g.street_done then
    perform _log(p_room, 'Everyone is all-in from the blinds');
  end if;
end $$;

-- Validate an action and (unless p_dry) apply it. The only place chips move during betting.
create or replace function public._apply(p_room uuid, p_player uuid, p_type text, p_amount int, p_dry boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
  p players;
  to_call int;
  pay int;
  min_to int;
  max_to int;
  n_live int;
  raise_size int;
begin
  select * into g from game_state where room_id = p_room;
  select * into r from rooms where id = p_room;
  select * into p from players where id = p_player and room_id = p_room for update;

  if not found then raise exception 'unauthorized'; end if;
  if r.status <> 'playing' then raise exception 'game_not_running'; end if;
  if g.stage not in ('preflop', 'flop', 'turn', 'river') or g.street_done then raise exception 'betting_closed'; end if;
  if g.turn_id is distinct from p_player or p.status <> 'active' then raise exception 'not_your_turn'; end if;
  if p_type not in ('fold', 'check', 'call', 'raise') then raise exception 'bad_action'; end if;

  to_call := g.current_bet - p.bet;
  max_to := p.bet + p.balance;
  min_to := least(g.current_bet + g.last_raise, max_to);

  if p_type = 'check' and to_call > 0 then raise exception 'cannot_check'; end if;
  if p_type = 'call' and to_call <= 0 then raise exception 'nothing_to_call'; end if;
  if p_type = 'raise' then
    if p_amount is null or p_amount <= g.current_bet then raise exception 'raise_must_exceed_bet'; end if;
    if p_amount > max_to then raise exception 'not_enough_chips'; end if;
    if p_amount < min_to then raise exception 'raise_too_small'; end if;
  end if;

  if p_dry then return; end if;

  if p_type = 'fold' then
    update players set status = 'folded', acted = true where id = p.id;
    perform _log(p_room, p.name || ' folds');
  elsif p_type = 'check' then
    update players set acted = true where id = p.id;
    perform _log(p_room, p.name || ' checks');
  elsif p_type = 'call' then
    pay := least(to_call, p.balance);
    update players
       set balance = balance - pay, bet = bet + pay, committed = committed + pay, acted = true,
           status = case when balance - pay = 0 then 'all_in' else status end
     where id = p.id;
    perform _log(p_room, p.name || ' calls ' || pay || case when p.balance - pay = 0 then ' (all-in)' else '' end);
  else
    pay := p_amount - p.bet;
    raise_size := p_amount - g.current_bet;
    update players
       set balance = balance - pay, bet = p_amount, committed = committed + pay, acted = true,
           status = case when balance - pay = 0 then 'all_in' else status end
     where id = p.id;
    -- a raise (even a short all-in one) lets everyone who still has chips act again
    update players set acted = false where room_id = p_room and status = 'active' and id <> p.id;
    update game_state
       set current_bet = p_amount,
           last_raise = case when raise_size >= last_raise then raise_size else last_raise end
     where room_id = p_room;
    perform _log(p_room, p.name || case when g.current_bet = 0 then ' bets ' else ' raises to ' end || p_amount
                         || case when p.balance - pay = 0 then ' (all-in)' else '' end);
  end if;

  perform _pot_sync(p_room);
  perform _cancel_pending(p_room);

  select count(*) into n_live from players where room_id = p_room and status in ('active', 'all_in');
  if n_live = 1 then
    perform _finish_uncontested(p_room);
  else
    perform _refresh_street(p_room, p.seat);
  end if;
end $$;

-- ------------------------------------------------------------------ 4. public API ----
create or replace function public.create_room(
  p_name text, p_buy_in int default 1000, p_small_blind int default 10, p_big_blind int default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_room rooms;
  v_player players;
  v_token uuid;
  v_name text := left(btrim(coalesce(p_name, '')), 20);
  v_code text;
  tries int := 0;
begin
  if v_name = '' then v_name := 'Host'; end if;
  if coalesce(p_buy_in, 0) < 1 or p_buy_in > 1000000 then raise exception 'bad_buy_in'; end if;
  if coalesce(p_small_blind, 0) < 1 or coalesce(p_big_blind, 0) < p_small_blind or p_big_blind > 1000000 then
    raise exception 'bad_blinds';
  end if;

  loop
    v_code := lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');
    begin
      insert into rooms (code, status, base_balance, small_blind, big_blind)
      values (v_code, 'waiting', p_buy_in, p_small_blind, p_big_blind)
      returning * into v_room;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 25 then raise exception 'no_room_code_available'; end if;
    end;
  end loop;

  insert into game_state (room_id) values (v_room.id);
  insert into players (room_id, name, balance, is_host, status, seat)
  values (v_room.id, v_name, v_room.base_balance, true, 'waiting', 1)
  returning * into v_player;
  insert into player_secrets (player_id) values (v_player.id) returning token into v_token;

  perform _log(v_room.id, v_name || ' opened the table');
  return jsonb_build_object(
    'room_id', v_room.id, 'code', v_room.code, 'player_id', v_player.id, 'token', v_token);
end $$;

create or replace function public.join_room(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_room rooms;
  v_player players;
  v_token uuid;
  v_name text := left(btrim(coalesce(p_name, '')), 20);
  v_seat int;
begin
  select * into v_room from rooms where code = btrim(coalesce(p_code, ''));
  if not found then raise exception 'room_not_found'; end if;
  if v_name = '' then v_name := 'Player'; end if;

  perform _lock(v_room.id);
  select * into v_room from rooms where id = v_room.id;      -- re-read under the lock
  if v_room.status = 'ended' then raise exception 'game_ended'; end if;

  if exists (select 1 from players where room_id = v_room.id and status <> 'left' and lower(name) = lower(v_name)) then
    raise exception 'name_taken';
  end if;
  if (select count(*) from players where room_id = v_room.id and status <> 'left') >= 10 then
    raise exception 'table_full';
  end if;

  select coalesce(max(seat), 0) + 1 into v_seat from players where room_id = v_room.id;
  insert into players (room_id, name, balance, is_host, status, seat)
  values (v_room.id, v_name, v_room.base_balance, false, 'waiting', v_seat)
  returning * into v_player;
  insert into player_secrets (player_id) values (v_player.id) returning token into v_token;

  perform _log(v_room.id, v_name || ' joined');
  perform _notify(v_room.id);
  return jsonb_build_object(
    'room_id', v_room.id, 'code', v_room.code, 'player_id', v_player.id, 'token', v_token);
end $$;

create or replace function public.get_table(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
  g game_state;
  t players;
  v_turn jsonb := null;
  v_pots jsonb := '[]'::jsonb;
begin
  select * into r from rooms where id = p_room;
  if not found then return null; end if;
  select * into g from game_state where room_id = p_room;

  if g.turn_id is not null then
    select * into t from players where id = g.turn_id;
    v_turn := jsonb_build_object(
      'player_id', t.id,
      'to_call', least(greatest(g.current_bet - t.bet, 0), t.balance),
      'can_check', g.current_bet - t.bet <= 0,
      'can_raise', t.bet + t.balance > g.current_bet,
      'min_raise_to', least(g.current_bet + g.last_raise, t.bet + t.balance),
      'max_raise_to', t.bet + t.balance);
  end if;

  if g.stage = 'showdown' then
    select coalesce(jsonb_agg(jsonb_build_object('idx', idx, 'amount', amount, 'eligible', to_jsonb(eligible)) order by idx), '[]'::jsonb)
      into v_pots from _compute_pots(p_room);
  end if;

  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'status', r.status, 'base_balance', r.base_balance,
      'small_blind', r.small_blind, 'big_blind', r.big_blind, 'require_approval', r.require_approval),
    'game', jsonb_build_object(
      'hand_no', g.hand_no, 'stage', g.stage, 'pot', g.pot, 'current_bet', g.current_bet,
      'last_raise', g.last_raise, 'dealer_id', g.dealer_id, 'sb_id', g.sb_id, 'bb_id', g.bb_id,
      'turn_id', g.turn_id, 'street_done', g.street_done, 'betting_closed', g.betting_closed,
      'uncontested', g.uncontested, 'updated_at', g.updated_at),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'balance', p.balance, 'is_host', p.is_host, 'status', p.status,
        'bet', p.bet, 'committed', p.committed, 'acted', p.acted, 'seat', p.seat) order by p.seat)
        from players p where p.room_id = p_room and p.status <> 'left'), '[]'::jsonb),
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'player_id', a.player_id, 'type', a.type, 'amount', a.amount, 'created_at', a.created_at)
        order by a.created_at)
        from actions a where a.room_id = p_room and a.status = 'pending'), '[]'::jsonb),
    'turn', v_turn,
    'pots', v_pots,
    'log', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'hand_no', l.hand_no, 'message', l.message) order by l.id)
        from (select * from game_log where room_id = p_room order by id desc limit 40) l), '[]'::jsonb));
end $$;

create or replace function public.update_settings(
  p_room uuid, p_player uuid, p_token uuid,
  p_buy_in int default null, p_small_blind int default null, p_big_blind int default null,
  p_require_approval boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  v_small int;
  v_big int;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into r from rooms where id = p_room;

  v_small := coalesce(p_small_blind, r.small_blind);
  v_big := coalesce(p_big_blind, r.big_blind);
  if v_small < 1 or v_big < v_small or v_big > 1000000 then raise exception 'bad_blinds'; end if;

  if p_buy_in is not null and p_buy_in <> r.base_balance then
    if r.status <> 'waiting' then raise exception 'buy_in_locked'; end if;
    if p_buy_in < 1 or p_buy_in > 1000000 then raise exception 'bad_buy_in'; end if;
    update players set balance = p_buy_in where room_id = p_room and status <> 'left';
  end if;

  update rooms
     set base_balance = coalesce(p_buy_in, base_balance), small_blind = v_small, big_blind = v_big,
         require_approval = coalesce(p_require_approval, require_approval)
   where id = p_room;
  perform _notify(p_room);
end $$;

create or replace function public.start_game(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r rooms;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into r from rooms where id = p_room;
  if r.status <> 'waiting' then raise exception 'already_started'; end if;
  if (select count(*) from players where room_id = p_room and status <> 'left') < 2 then
    raise exception 'not_enough_players';
  end if;
  update rooms set status = 'playing' where id = p_room;
  perform _begin_hand(p_room);
  perform _notify(p_room);
end $$;

create or replace function public.submit_action(
  p_room uuid, p_player uuid, p_token uuid, p_type text, p_amount int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me players;
  r rooms;
  g game_state;
  v_id uuid;
begin
  me := _auth(p_room, p_player, p_token);
  g := _lock(p_room);
  select * into r from rooms where id = p_room;

  perform _apply(p_room, p_player, p_type, p_amount, true);        -- is it legal right now?
  update actions set status = 'cancelled'
   where room_id = p_room and player_id = p_player and status = 'pending';

  if me.is_host or not r.require_approval then
    insert into actions (room_id, player_id, type, amount, status, hand_no)
    values (p_room, p_player, p_type, p_amount, 'approved', g.hand_no) returning id into v_id;
    perform _apply(p_room, p_player, p_type, p_amount);
    perform _notify(p_room);
    return jsonb_build_object('status', 'applied', 'action_id', v_id);
  end if;

  insert into actions (room_id, player_id, type, amount, status, hand_no)
  values (p_room, p_player, p_type, p_amount, 'pending', g.hand_no) returning id into v_id;
  perform _notify(p_room);
  return jsonb_build_object('status', 'pending', 'action_id', v_id);
end $$;

create or replace function public.cancel_action(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _auth(p_room, p_player, p_token);
  perform _lock(p_room);
  update actions set status = 'cancelled'
   where room_id = p_room and player_id = p_player and status = 'pending';
  perform _notify(p_room);
end $$;

create or replace function public.resolve_action(
  p_room uuid, p_player uuid, p_token uuid, p_action uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  a actions;
  v_name text;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into a from actions where id = p_action and room_id = p_room and status = 'pending' for update;
  if not found then raise exception 'action_gone'; end if;
  select name into v_name from players where id = a.player_id;

  if p_approve then
    perform _apply(p_room, a.player_id, a.type, a.amount);
    update actions set status = 'approved' where id = a.id;
  else
    update actions set status = 'rejected' where id = a.id;
    perform _log(p_room, 'Host sent back ' || v_name || '''s ' || a.type);
  end if;
  perform _notify(p_room);
end $$;

-- The host acts for whoever's turn it is (dead phone, AFK, mistake).
create or replace function public.host_act(
  p_room uuid, p_player uuid, p_token uuid, p_target uuid, p_type text, p_amount int default 0)
returns void language plpgsql security definer set search_path = public as $$
declare g game_state;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  insert into actions (room_id, player_id, type, amount, status, hand_no)
  values (p_room, p_target, p_type, p_amount, 'approved', g.hand_no);
  perform _apply(p_room, p_target, p_type, p_amount);
  perform _notify(p_room);
end $$;

create or replace function public.advance_stage(
  p_room uuid, p_player uuid, p_token uuid, p_to_showdown boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
  v_next text;
  d_seat int;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  select * into r from rooms where id = p_room;

  if g.stage not in ('preflop', 'flop', 'turn', 'river') then raise exception 'no_hand_in_progress'; end if;
  if not g.street_done then raise exception 'betting_not_finished'; end if;
  if p_to_showdown and not g.betting_closed and g.stage <> 'river' then raise exception 'betting_not_closed'; end if;

  v_next := case when p_to_showdown then 'showdown'
                 else case g.stage when 'preflop' then 'flop' when 'flop' then 'turn'
                                   when 'turn' then 'river' else 'showdown' end end;

  update players set bet = 0, acted = false where room_id = p_room;
  update game_state
     set stage = v_next, current_bet = 0, last_raise = coalesce(nullif(g.hand_big_blind, 0), r.big_blind), turn_id = null
   where room_id = p_room;
  perform _cancel_pending(p_room);
  perform _log(p_room, case v_next when 'showdown' then 'Showdown' else initcap(v_next) end);

  if v_next = 'showdown' then
    update game_state set street_done = true, betting_closed = true where room_id = p_room;
  else
    select seat into d_seat from players where id = g.dealer_id;
    perform _refresh_street(p_room, d_seat);                -- first to act: left of the dealer
  end if;
  perform _notify(p_room);
end $$;

create or replace function public.award_pots(
  p_room uuid, p_player uuid, p_token uuid, p_awards jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  pot record;
  v_winners uuid[];
  v_ordered uuid[];
  k int;
  share int;
  rem int;
  d_seat int;
  i int;
  w uuid;
  v_names text;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if g.stage <> 'showdown' then raise exception 'not_at_showdown'; end if;
  select seat into d_seat from players where id = g.dealer_id;
  if g.pot > 0 and not exists (select 1 from _compute_pots(p_room)) then raise exception 'no_eligible_players'; end if;

  for pot in select * from _compute_pots(p_room) order by idx loop
    select array_agg(x::uuid) into v_winners
      from (select jsonb_array_elements_text(e -> 'winners') as x
              from jsonb_array_elements(coalesce(p_awards, '[]'::jsonb)) e
             where (e ->> 'pot')::int = pot.idx) s;

    if v_winners is null or cardinality(v_winners) = 0 then
      if cardinality(pot.eligible) = 1 then
        v_winners := pot.eligible;
      else
        raise exception 'missing_award';
      end if;
    end if;
    if exists (select 1 from unnest(v_winners) u where not (u = any (pot.eligible))) then
      raise exception 'winner_not_eligible';
    end if;
    select array_agg(distinct u) into v_winners from unnest(v_winners) u;

    -- chips that don't divide evenly go one by one to the winners closest to the left of the dealer
    select array_agg(id order by (seat > coalesce(d_seat, 0)) desc, seat asc) into v_ordered
      from players where id = any (v_winners);
    k := cardinality(v_ordered);
    share := pot.amount / k;
    rem := pot.amount % k;
    i := 0;
    foreach w in array v_ordered loop
      i := i + 1;
      update players set balance = balance + share + case when i <= rem then 1 else 0 end where id = w;
    end loop;

    select string_agg(name, ' & ' order by seat) into v_names from players where id = any (v_ordered);
    perform _log(p_room, v_names || ' win' || case when k = 1 then 's ' else ' ' end || pot.amount
                         || case when g.stage = 'showdown' and pot.idx > 0 then ' (side pot ' || pot.idx || ')' else '' end);
  end loop;

  update players set bet = 0, committed = 0, acted = false where room_id = p_room;
  update game_state set stage = 'between', pot = 0, current_bet = 0, turn_id = null where room_id = p_room;
  perform _cancel_pending(p_room);
  perform _notify(p_room);
end $$;

create or replace function public.next_hand(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g game_state;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if (select status from rooms where id = p_room) <> 'playing' then raise exception 'game_ended'; end if;
  if g.stage <> 'between' then raise exception 'hand_not_finished'; end if;
  perform _begin_hand(p_room);
  perform _notify(p_room);
end $$;

create or replace function public.adjust_balance(
  p_room uuid, p_player uuid, p_token uuid, p_target uuid, p_delta int)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  t players;
  v_new int;
begin
  perform _auth(p_room, p_player, p_token, true);
  if p_delta is null then raise exception 'bad_delta'; end if;
  g := _lock(p_room);
  select * into t from players where id = p_target and room_id = p_room and status <> 'left' for update;
  if not found then raise exception 'player_not_found'; end if;
  if g.stage in ('preflop', 'flop', 'turn', 'river', 'showdown') and t.status in ('active', 'all_in') then
    raise exception 'adjust_between_hands';
  end if;
  v_new := least(10000000, greatest(0, t.balance::bigint + p_delta))::int;
  update players set balance = v_new where id = t.id;
  perform _log(p_room, 'Host set ' || t.name || '''s chips to ' || v_new);
  perform _notify(p_room);
end $$;

-- Leave (or be removed from) the table. Chips already in the pot stay in the pot.
create or replace function public._remove(p_room uuid, p_target uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  t players;
  r rooms;
  n_live int;
begin
  g := _lock(p_room);
  select * into t from players where id = p_target and room_id = p_room for update;
  if not found or t.status = 'left' then return; end if;
  select * into r from rooms where id = p_room;

  -- until the pot is awarded, the people who can win it have to stay seated (their chips are in it)
  if g.stage = 'showdown' and t.status in ('active', 'all_in') then raise exception 'finish_the_hand_first'; end if;

  if r.status = 'waiting' then
    delete from players where id = p_target;               -- frees the name; secrets cascade
    perform _log(p_room, t.name || ' left');
    return;
  end if;

  if t.status in ('active', 'all_in') and g.stage in ('preflop', 'flop', 'turn', 'river') then
    update players set status = 'left', acted = true where id = t.id;
    update actions set status = 'cancelled' where room_id = p_room and player_id = t.id and status = 'pending';
    perform _log(p_room, t.name || ' left the table');
    select count(*) into n_live from players where room_id = p_room and status in ('active', 'all_in');
    if n_live = 1 then
      perform _finish_uncontested(p_room);
    elsif not g.street_done then
      -- if the leaver was on the clock, move on from their seat; otherwise keep the turn exactly where it was
      -- (look from just before the current turn holder's seat, so they are found first)
      if g.turn_id = t.id then
        perform _refresh_street(p_room, t.seat);
      else
        perform _refresh_street(p_room, coalesce((select seat from players where id = g.turn_id), 1) - 1);
      end if;
    end if;
  else
    update players set status = 'left' where id = t.id;
    perform _log(p_room, t.name || ' left the table');
  end if;
end $$;

create or replace function public.remove_player(p_room uuid, p_player uuid, p_token uuid, p_target uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t players;
begin
  perform _auth(p_room, p_player, p_token, true);
  select * into t from players where id = p_target and room_id = p_room;
  if not found then raise exception 'player_not_found'; end if;
  if t.is_host then raise exception 'host_cannot_leave'; end if;
  perform _remove(p_room, p_target);
  perform _notify(p_room);
end $$;

create or replace function public.leave_room(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me players;
begin
  me := _auth(p_room, p_player, p_token);
  if me.is_host then raise exception 'host_cannot_leave'; end if;
  perform _remove(p_room, p_player);
  perform _notify(p_room);
end $$;

create or replace function public.end_game(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g game_state;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if g.stage in ('preflop', 'flop', 'turn', 'river', 'showdown') then raise exception 'finish_the_hand_first'; end if;
  update rooms set status = 'ended' where id = p_room;
  update game_state set stage = 'between', turn_id = null where room_id = p_room;
  perform _log(p_room, 'Game over');
  perform _notify(p_room);
end $$;

-- Housekeeping for the project owner (run it from the SQL editor, or schedule it with pg_cron):
--   select public.purge_stale_rooms(7);   -- deletes tables nobody has touched for 7 days
create or replace function public.purge_stale_rooms(p_days int default 7)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with gone as (
    delete from rooms r
     where coalesce((select max(updated_at) from game_state g where g.room_id = r.id), r.created_at)
           < now() - make_interval(days => p_days)
    returning 1)
  select count(*) into n from gone;
  return n;
end $$;

-- ------------------------------------------------------------------ 5. permissions ---
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (p.proname like '\_%' escape '\'
            or p.proname = 'purge_stale_rooms'
            or p.proname in ('create_room', 'join_room', 'get_table', 'update_settings', 'start_game',
                             'submit_action', 'cancel_action', 'resolve_action', 'host_act', 'advance_stage',
                             'award_pots', 'next_hand', 'adjust_balance', 'remove_player', 'leave_room',
                             'end_game'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;

  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('create_room', 'join_room', 'get_table', 'update_settings', 'start_game',
                         'submit_action', 'cancel_action', 'resolve_action', 'host_act', 'advance_stage',
                         'award_pots', 'next_hand', 'adjust_balance', 'remove_player', 'leave_room', 'end_game')
  loop
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;
