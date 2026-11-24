-- =====================================================================================
-- Stackora game night (run AFTER setup.sql and 002_game_engine.sql; safe to run again)
--
-- What this adds
--   Trust      undo the last action, hand the host role over, co-hosts, a chip ledger (buy-ins, rebuys,
--              top-ups), rebuy requests, settle-up results, the real all-in rule (a short all-in raise does
--              not reopen the betting), and repeat-safe taps (a retried request is never applied twice).
--   Game feel  approvals only for bets and raises (optionally only big ones, or auto after N seconds),
--              a shot clock with a time bank,
--              antes, straddles, bomb pots, run it twice, a public table display.
--   Tourneys   blind levels with breaks, pause / skip, eliminations, places and payouts.
--   History    clubs with a leaderboard, saved results, full hand history for export.
--   Running    private tables (PIN, host lets players in), a client error log, scheduled cleanup.
--
-- Chips are conserved: sum(balance) + sum(committed) always equals the chips in the ledger.
-- =====================================================================================

-- ------------------------------------------------------------------ 1. columns ------
alter table public.rooms
  add column if not exists ante int not null default 0,
  add column if not exists straddle boolean not null default false,
  add column if not exists approval_threshold int not null default 0,
  add column if not exists approval_timeout int not null default 0,
  add column if not exists shot_clock int not null default 0,
  add column if not exists time_bank int not null default 0,
  add column if not exists buy_in_price numeric(12, 2) not null default 0,
  add column if not exists currency text not null default '₹',
  add column if not exists pin text,
  add column if not exists join_approval boolean not null default false,
  add column if not exists mode text not null default 'cash',
  add column if not exists blind_levels jsonb not null default '[]'::jsonb,
  add column if not exists payouts jsonb not null default '[50, 30, 20]'::jsonb,
  add column if not exists rebuy_levels int not null default 0,
  add column if not exists allow_rebuys boolean not null default true;

alter table public.players
  add column if not exists acted_bet int not null default 0,
  add column if not exists time_bank int not null default 0,
  add column if not exists start_stack int not null default 0,
  add column if not exists hands_played int not null default 0,
  add column if not exists eliminated_hand int,
  add column if not exists eliminated_stack int,
  add column if not exists is_cohost boolean not null default false;

alter table public.game_state
  add column if not exists straddle_id uuid references public.players(id) on delete set null,
  add column if not exists is_bomb boolean not null default false,
  add column if not exists bomb_next int not null default 0,
  add column if not exists turn_started_at timestamptz,
  add column if not exists level_idx int not null default 0,
  add column if not exists level_started_at timestamptz,
  add column if not exists paused_at timestamptz;

alter table public.actions
  add column if not exists request_id uuid;
create unique index if not exists actions_request_idx on public.actions(player_id, request_id) where request_id is not null;

-- every chip that comes onto the table: buy-ins, rebuys and host adjustments
create table if not exists public.ledger (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  kind text not null check (kind in ('buy_in', 'rebuy', 'adjust')),
  chips int not null,
  money numeric(12, 2) not null default 0,
  hand_no int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ledger_room_idx on public.ledger(room_id, player_id);

create table if not exists public.rebuy_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  amount int not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists rebuy_requests_room_idx on public.rebuy_requests(room_id, status);

-- table state saved before each move, so the host can undo it (kept for the current hand only)
create table if not exists public.undo_snapshots (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  hand_no int not null,
  label text not null,
  state jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists undo_snapshots_room_idx on public.undo_snapshots(room_id, id desc);

-- host requests already handled (a double tap or a retry after a dropped connection is ignored)
create table if not exists public.done_requests (
  request_id uuid primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.hand_wins (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  hand_no int not null,
  player_id uuid not null,
  amount int not null,
  created_at timestamptz not null default now()
);
create index if not exists hand_wins_room_idx on public.hand_wins(room_id, hand_no);

create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.rooms add column if not exists club_id uuid references public.clubs(id) on delete set null;

-- results survive the room being cleaned up, so a club's history keeps every game
create table if not exists public.game_results (
  id bigint generated always as identity primary key,
  club_id uuid references public.clubs(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete set null,
  room_code text not null,
  mode text not null,
  ended_at timestamptz not null default now(),
  player_id uuid,
  player_name text not null,
  place int not null,
  entries int not null default 0,
  total_in int not null default 0,
  final_chips int not null default 0,
  net_chips int not null default 0,
  paid numeric(12, 2) not null default 0,
  prize numeric(12, 2) not null default 0,
  net_money numeric(12, 2) not null default 0,
  hands_played int not null default 0,
  hands_won int not null default 0,
  biggest_pot int not null default 0
);
alter table public.game_results add column if not exists currency text not null default '₹';
create index if not exists game_results_club_idx on public.game_results(club_id, ended_at desc);
create index if not exists game_results_room_idx on public.game_results(room_id);

create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  room_id uuid,
  message text not null,
  stack text,
  url text,
  agent text
);
create index if not exists client_errors_at_idx on public.client_errors(at desc);

do $$
begin
  alter table public.players drop constraint if exists players_status_check;
  alter table public.players add constraint players_status_check
    check (status in ('pending', 'waiting', 'active', 'folded', 'all_in', 'out', 'left'));
  if not exists (select 1 from pg_constraint where conname = 'rooms_mode_check') then
    alter table public.rooms add constraint rooms_mode_check check (mode in ('cash', 'tournament'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rooms_ante_check') then
    alter table public.rooms add constraint rooms_ante_check check (ante >= 0);
  end if;
end $$;

-- games already running before this upgrade: record the buy-in everyone has, so the ledger balances
insert into public.ledger (room_id, player_id, kind, chips, money)
select p.room_id, p.id, 'buy_in', p.balance + p.committed, 0
  from public.players p join public.rooms r on r.id = p.room_id
 where r.status in ('playing', 'ended') and p.status not in ('pending')
   and not exists (select 1 from public.ledger l where l.room_id = p.room_id)
   and p.balance + p.committed > 0;

-- ------------------------------------------------------------------ 2. lock down -----
alter table public.ledger enable row level security;
alter table public.rebuy_requests enable row level security;
alter table public.undo_snapshots enable row level security;
alter table public.done_requests enable row level security;
alter table public.hand_wins enable row level security;
alter table public.clubs enable row level security;
alter table public.game_results enable row level security;
alter table public.client_errors enable row level security;

revoke all on table public.ledger, public.rebuy_requests, public.undo_snapshots, public.done_requests,
                    public.hand_wins, public.clubs, public.game_results, public.client_errors
  from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- functions whose argument lists change are dropped first (a second version would make calls ambiguous)
drop function if exists public.join_room(text, text);
drop function if exists public.update_settings(uuid, uuid, uuid, int, int, int, boolean);
drop function if exists public.submit_action(uuid, uuid, uuid, text, int);
drop function if exists public.advance_stage(uuid, uuid, uuid, boolean);
drop function if exists public.award_pots(uuid, uuid, uuid, jsonb);
drop function if exists public.next_hand(uuid, uuid, uuid);

-- ------------------------------------------------------------------ 3. helpers -------
-- The host, or a co-host, for host actions. p_owner: the host only.
create or replace function public._auth(p_room uuid, p_player uuid, p_token uuid, p_need_host boolean default false)
returns public.players language plpgsql security definer set search_path = public as $$
declare v players;
begin
  select p.* into v
    from players p join player_secrets s on s.player_id = p.id
   where p.id = p_player and p.room_id = p_room and s.token = p_token;
  if not found or v.status = 'left' then raise exception 'unauthorized'; end if;
  if p_need_host and not (v.is_host or v.is_cohost) then raise exception 'host_only'; end if;
  return v;
end $$;

-- true when this request was already handled (and records it otherwise). Call after taking the room lock.
create or replace function public._seen(p_room uuid, p_request uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if p_request is null then return false; end if;
  insert into done_requests (request_id, room_id) values (p_request, p_room)
  on conflict (request_id) do nothing returning 1 into v;
  return v is null;
end $$;

create or replace function public._chip_value(p_room uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select case when base_balance > 0 then buy_in_price / base_balance else 0 end from rooms where id = p_room;
$$;

create or replace function public._record(p_room uuid, p_player uuid, p_kind text, p_chips int)
returns void language sql security definer set search_path = public as $$
  insert into ledger (room_id, player_id, kind, chips, money, hand_no)
  select p_room, p_player, p_kind, p_chips, round(p_chips * _chip_value(p_room), 2),
         coalesce((select hand_no from game_state where room_id = p_room), 0)
   where p_chips <> 0;
$$;

-- Snapshot the table before a move. Undo restores the newest one.
create or replace function public._snapshot(p_room uuid, p_label text)
returns void language sql security definer set search_path = public as $$
  insert into undo_snapshots (room_id, hand_no, label, state)
  select p_room, g.hand_no, p_label,
         jsonb_build_object(
           'game', to_jsonb(g),
           'players', (select jsonb_agg(jsonb_build_object(
                          'id', p.id, 'status', p.status, 'balance', p.balance, 'bet', p.bet,
                          'committed', p.committed, 'acted', p.acted, 'acted_bet', p.acted_bet))
                         from players p where p.room_id = p_room))
    from game_state g where g.room_id = p_room;
$$;

-- Chips changed outside of betting (rebuy, adjustment, someone left): older snapshots would be wrong.
create or replace function public._forget_undo(p_room uuid)
returns void language sql security definer set search_path = public as $$
  delete from undo_snapshots where room_id = p_room;
$$;

create or replace function public._post_blind(p_player uuid, p_amount int)
returns void language sql security definer set search_path = public as $$
  update players
     set balance = balance - least(p_amount, balance),
         bet = bet + least(p_amount, balance),
         committed = committed + least(p_amount, balance),
         status = case when balance - least(p_amount, balance) = 0 then 'all_in' else status end
   where id = p_player;
$$;

-- Decide who acts next (or that the betting round is over). Starts the shot clock for a new turn.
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
     and not (n_active = 1 and bet >= g.current_bet)
   order by (seat > coalesce(p_after_seat, 0)) desc, seat asc
   limit 1;

  if v_turn is null then
    update game_state set turn_id = null, street_done = true, betting_closed = (n_active <= 1) where room_id = p_room;
  else
    update game_state
       set turn_id = v_turn, street_done = false, betting_closed = false,
           turn_started_at = case when turn_id is distinct from v_turn or turn_started_at is null then now()
                                  else turn_started_at end
     where room_id = p_room;
  end if;
end $$;

-- Pay p_amount to the winners; odd chips go one by one to the winners closest to the left of the dealer.
create or replace function public._pay(p_room uuid, p_winners uuid[], p_amount int)
returns text language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  d_seat int;
  v_ordered uuid[];
  k int;
  share int;
  rem int;
  i int := 0;
  w uuid;
begin
  select * into g from game_state where room_id = p_room;
  select seat into d_seat from players where id = g.dealer_id;
  select array_agg(id order by (seat > coalesce(d_seat, 0)) desc, seat asc) into v_ordered
    from players where id = any (p_winners);
  k := cardinality(v_ordered);
  share := p_amount / k;
  rem := p_amount % k;
  foreach w in array v_ordered loop
    i := i + 1;
    update players set balance = balance + share + case when i <= rem then 1 else 0 end where id = w;
    insert into hand_wins (room_id, hand_no, player_id, amount)
    values (p_room, g.hand_no, w, share + case when i <= rem then 1 else 0 end);
  end loop;
  return (select string_agg(name, ' & ' order by seat) from players where id = any (v_ordered));
end $$;

create or replace function public._finish_uncontested(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  v_winner players;
begin
  select * into g from game_state where room_id = p_room;
  select * into v_winner from players where room_id = p_room and status in ('active', 'all_in') limit 1;
  perform _pay(p_room, array[v_winner.id], g.pot);
  perform _log(p_room, v_winner.name || ' wins ' || g.pot || ' (everyone else folded)');
  update players set bet = 0, committed = 0, acted = false, acted_bet = 0 where room_id = p_room;
  update game_state
     set stage = 'between', pot = 0, current_bet = 0, turn_id = null, street_done = true,
         betting_closed = true, uncontested = true
   where room_id = p_room;
  perform _cancel_pending(p_room);
end $$;

-- Where the tournament clock is: which level, how long it has left. Read-only.
create or replace function public._level_state(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
  g game_state;
  n int;
  idx int;
  elapsed numeric;
  dur numeric;
  lvl jsonb;
  v_now timestamptz;
  level_no int;
begin
  select * into r from rooms where id = p_room;
  select * into g from game_state where room_id = p_room;
  n := jsonb_array_length(r.blind_levels);
  if r.mode <> 'tournament' or n = 0 then return null; end if;
  if g.level_started_at is null then
    return jsonb_build_object('idx', 0, 'level', r.blind_levels -> 0, 'next', r.blind_levels -> 1, 'seconds_left', null,
                              'paused', false, 'started', false, 'count', n, 'level_no', 1);
  end if;

  v_now := coalesce(g.paused_at, now());
  elapsed := extract(epoch from (v_now - g.level_started_at));
  idx := least(g.level_idx, n - 1);
  loop
    lvl := r.blind_levels -> idx;
    dur := coalesce((lvl ->> 'minutes')::numeric, 15) * 60;
    exit when idx >= n - 1 or elapsed < dur;
    elapsed := elapsed - dur;
    idx := idx + 1;
  end loop;

  select count(*) into level_no
    from jsonb_array_elements(r.blind_levels) with ordinality e(v, i)
   where i <= idx + 1 and not coalesce((v ->> 'break')::boolean, false);

  return jsonb_build_object('idx', idx, 'level', lvl, 'next', r.blind_levels -> (idx + 1),
                            'elapsed', round(elapsed), 'seconds_left', greatest(0, round(dur - elapsed)),
                            'paused', g.paused_at is not null, 'started', true, 'count', n, 'level_no', level_no);
end $$;

-- Store the current level (so the next calculation starts from it). Returns the state.
create or replace function public._sync_level(p_room uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ls jsonb;
begin
  ls := _level_state(p_room);
  if ls is null or not (ls ->> 'started')::boolean then return ls; end if;
  update game_state
     set level_idx = (ls ->> 'idx')::int,
         level_started_at = coalesce(paused_at, now()) - make_interval(secs => (ls ->> 'elapsed')::numeric)
   where room_id = p_room;
  return ls;
end $$;

-- Tournament: players who finished the last hand with no chips are knocked out.
create or replace function public._eliminate(p_room uuid, p_hand int)
returns void language plpgsql security definer set search_path = public as $$
declare
  alive int;
  i int := 0;
  p record;
begin
  if p_hand <= 0 or (select mode from rooms where id = p_room) <> 'tournament' then return; end if;
  select count(*) into alive from players
   where room_id = p_room and status not in ('left', 'pending') and balance > 0;
  for p in
    select id, name from players
     where room_id = p_room and status not in ('left', 'pending') and balance = 0 and eliminated_hand is null
     order by start_stack desc, seat
  loop
    i := i + 1;
    update players set eliminated_hand = p_hand, eliminated_stack = start_stack, status = 'out' where id = p.id;
    perform _log(p_room, p.name || ' is out in place ' || (alive + i));
  end loop;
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
  v_str uuid;
  first_after int;
  bb_seat int;
  v_dealer_name text;
  ls jsonb;
  lvl jsonb;
  v_bomb int;
begin
  select * into g from _lock(p_room);
  select * into r from rooms where id = p_room;
  if r.status <> 'playing' then raise exception 'game_not_running'; end if;

  if r.mode = 'tournament' then
    ls := _sync_level(p_room);
    lvl := ls -> 'level';
    if coalesce((lvl ->> 'break')::boolean, false) then raise exception 'on_break'; end if;
    update rooms
       set small_blind = (lvl ->> 'sb')::int, big_blind = (lvl ->> 'bb')::int, ante = coalesce((lvl ->> 'ante')::int, 0)
     where id = p_room;
    select * into r from rooms where id = p_room;
    perform _eliminate(p_room, g.hand_no);
  end if;

  update players
     set status = case when status in ('left', 'pending') then status when balance > 0 then 'active' else 'out' end,
         bet = 0, committed = 0, acted = false, acted_bet = 0
   where room_id = p_room;
  update players set start_stack = balance, hands_played = hands_played + 1
   where room_id = p_room and status = 'active';

  select count(*) into n from players where room_id = p_room and status = 'active';
  if n < 2 then raise exception 'not_enough_players'; end if;

  delete from undo_snapshots where room_id = p_room;          -- a new hand: nothing to undo yet
  perform _cancel_pending(p_room);

  select seat into d_seat from players where id = g.dealer_id;
  v_dealer := _seat_after(p_room, d_seat, array['active']);
  select seat into d_seat from players where id = v_dealer;
  select name into v_dealer_name from players where id = v_dealer;
  v_bomb := g.bomb_next;

  if v_bomb > 0 then
    -- bomb pot: everyone puts the same amount in, there are no blinds, and betting starts on the flop
    update players
       set balance = balance - least(v_bomb, balance), committed = least(v_bomb, balance),
           status = case when balance <= v_bomb then 'all_in' else status end
     where room_id = p_room and status = 'active';
    update game_state
       set hand_no = hand_no + 1, stage = 'flop', dealer_id = v_dealer, sb_id = null, bb_id = null, straddle_id = null,
           current_bet = 0, last_raise = r.big_blind, hand_big_blind = r.big_blind, street_done = false,
           betting_closed = false, uncontested = false, turn_id = null, is_bomb = true, bomb_next = 0
     where room_id = p_room;
    perform _pot_sync(p_room);
    perform _log(p_room, 'Hand ' || (g.hand_no + 1) || ': ' || v_dealer_name || ' deals a bomb pot. Everyone puts in '
                         || v_bomb || '. Deal the flop');
    perform _refresh_street(p_room, d_seat);                      -- first to act: left of the dealer
  else
    if r.ante > 0 then
      update players
         set balance = balance - least(r.ante, balance), committed = least(r.ante, balance),
             status = case when balance <= r.ante then 'all_in' else status end
       where room_id = p_room and status = 'active';
    end if;

    if n = 2 then
      v_sb := v_dealer;                                         -- heads-up: the dealer posts the small blind
      v_bb := _seat_after(p_room, d_seat, array['active', 'all_in']);
    else
      v_sb := _seat_after(p_room, d_seat, array['active', 'all_in']);
      v_bb := _seat_after(p_room, (select seat from players where id = v_sb), array['active', 'all_in']);
    end if;
    perform _post_blind(v_sb, r.small_blind);
    perform _post_blind(v_bb, r.big_blind);
    select seat into bb_seat from players where id = v_bb;
    first_after := bb_seat;

    if r.straddle and n >= 3 then
      v_str := _seat_after(p_room, bb_seat, array['active']);
      if v_str is not null and v_str <> v_sb and v_str <> v_bb then
        perform _post_blind(v_str, r.big_blind * 2);
        select seat into first_after from players where id = v_str;   -- the straddler acts last before the flop
      else
        v_str := null;
      end if;
    end if;

    update game_state
       set hand_no = hand_no + 1, stage = 'preflop', dealer_id = v_dealer, sb_id = v_sb, bb_id = v_bb, straddle_id = v_str,
           current_bet = (select coalesce(max(bet), 0) from players where room_id = p_room),
           last_raise = r.big_blind, hand_big_blind = r.big_blind, street_done = false, betting_closed = false,
           uncontested = false, turn_id = null, is_bomb = false
     where room_id = p_room;
    perform _pot_sync(p_room);
    perform _log(p_room, 'Hand ' || (g.hand_no + 1) || ': ' || v_dealer_name || ' deals. Blinds '
                         || r.small_blind || '/' || r.big_blind
                         || case when r.ante > 0 then ', ante ' || r.ante else '' end
                         || case when v_str is not null then ', straddle ' || r.big_blind * 2 else '' end);
    perform _refresh_street(p_room, first_after);
  end if;

  select * into g from game_state where room_id = p_room;
  if g.street_done then
    perform _log(p_room, 'Everyone is all-in');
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
    -- A player who has already acted may only raise again after a full raise (one or several short all-ins
    -- adding up to at least the last full raise). Otherwise they can just call or fold.
    if p.acted and g.current_bet - p.acted_bet < g.last_raise then raise exception 'raise_not_reopened'; end if;
  end if;

  if p_dry then return; end if;

  perform _snapshot(p_room, p.name || '''s ' || case p_type when 'raise' then
                                  case when g.current_bet = 0 then 'bet' else 'raise' end else p_type end);

  if p_type = 'fold' then
    update players set status = 'folded', acted = true, acted_bet = g.current_bet where id = p.id;
    perform _log(p_room, p.name || ' folds');
  elsif p_type = 'check' then
    update players set acted = true, acted_bet = g.current_bet where id = p.id;
    perform _log(p_room, p.name || ' checks');
  elsif p_type = 'call' then
    pay := least(to_call, p.balance);
    update players
       set balance = balance - pay, bet = bet + pay, committed = committed + pay, acted = true, acted_bet = g.current_bet,
           status = case when balance - pay = 0 then 'all_in' else status end
     where id = p.id;
    perform _log(p_room, p.name || ' calls ' || pay || case when p.balance - pay = 0 then ' (all-in)' else '' end);
  else
    pay := p_amount - p.bet;
    raise_size := p_amount - g.current_bet;
    update players
       set balance = balance - pay, bet = p_amount, committed = committed + pay, acted = true, acted_bet = p_amount,
           status = case when balance - pay = 0 then 'all_in' else status end
     where id = p.id;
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

create or replace function public._do_rebuy(p_room uuid, p_target uuid, p_amount int)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  t players;
  v_add int;
begin
  select * into g from game_state where room_id = p_room;
  select * into t from players where id = p_target and room_id = p_room for update;
  if not found or t.status in ('left', 'pending') then raise exception 'player_not_found'; end if;
  if g.stage in ('preflop', 'flop', 'turn', 'river', 'showdown') and t.status in ('active', 'all_in') then
    raise exception 'adjust_between_hands';
  end if;
  v_add := least(p_amount, 10000000 - t.balance);
  if v_add <= 0 then raise exception 'bad_amount'; end if;
  update players
     set balance = balance + v_add, eliminated_hand = null, eliminated_stack = null,
         status = case when status = 'out' then 'waiting' else status end
   where id = t.id;
  perform _record(p_room, t.id, 'rebuy', v_add);
  perform _forget_undo(p_room);
  perform _log(p_room, t.name || ' rebuys for ' || v_add);
end $$;

-- Results for everyone who bought in, and the room marked as over. Runs once.
create or replace function public._finish_game(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  v_value numeric;
  v_entries int;
  v_pool numeric;
  v_given numeric;
begin
  select * into r from rooms where id = p_room for update;
  if r.status = 'ended' then return; end if;
  update rooms set status = 'ended' where id = p_room;
  update game_state set stage = 'between', turn_id = null where room_id = p_room;
  perform _cancel_pending(p_room);
  update rebuy_requests set status = 'cancelled' where room_id = p_room and status = 'pending';
  v_value := _chip_value(p_room);
  select count(*) into v_entries from ledger where room_id = p_room and kind in ('buy_in', 'rebuy');
  v_pool := v_entries * r.buy_in_price;

  insert into game_results (club_id, room_id, room_code, mode, player_id, player_name, place, entries, total_in,
                            final_chips, net_chips, paid, prize, net_money, hands_played, hands_won, biggest_pot, currency)
  select r.club_id, r.id, r.code, r.mode, t.id, t.name, t.place, t.entries, t.chips, t.balance, t.balance - t.chips,
         case when r.mode = 'tournament' then t.entries * r.buy_in_price else t.money end,
         case when r.mode = 'tournament' then coalesce(round(v_pool * (r.payouts ->> (t.place - 1))::numeric / 100, 2), 0)
              else round(t.balance * v_value, 2) end,
         0, t.hands_played, t.hands, t.best, r.currency
    from (select p.id, p.name, p.balance, p.hands_played, l.chips, l.money, l.entries,
                 coalesce(w.hands, 0) as hands, coalesce(w.best, 0) as best,
                 case when r.mode = 'tournament' then
                   row_number() over (order by (case when p.status <> 'left' and p.balance > 0 then 0 else 1 end),
                                               (case when p.status <> 'left' and p.balance > 0 then -p.balance else 0 end),
                                               p.eliminated_hand desc nulls last, p.eliminated_stack desc nulls last, p.seat)
                 else rank() over (order by p.balance - l.chips desc) end::int as place
            from players p
            join (select player_id, sum(chips)::int as chips, sum(money) as money,
                         count(*) filter (where kind in ('buy_in', 'rebuy'))::int as entries
                    from ledger where room_id = p_room group by player_id) l on l.player_id = p.id
            left join (select player_id, count(*)::int as hands, max(won)::int as best
                         from (select player_id, hand_no, sum(amount) as won from hand_wins where room_id = p_room
                                group by player_id, hand_no) x
                        group by player_id) w on w.player_id = p.id
           where p.room_id = p_room and p.status <> 'pending') t;

  if r.mode = 'tournament' then
    -- rounding leftovers go to the winner, so the prizes add up to the pool exactly
    select coalesce(sum(prize), 0) into v_given from game_results where room_id = p_room;
    if v_pool > 0 and v_given > 0 and v_given <> v_pool then
      update game_results set prize = prize + (v_pool - v_given) where room_id = p_room and place = 1;
    end if;
    update game_results set net_money = prize - paid where room_id = p_room;
  else
    update game_results set net_money = round(net_chips * v_value, 2) where room_id = p_room;
  end if;

  perform _log(p_room, 'Game over');
end $$;

-- ------------------------------------------------------------------ 4. public API ----
create or replace function public.join_room(p_code text, p_name text, p_pin text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_room rooms;
  v_player players;
  v_token uuid;
  v_name text := left(btrim(coalesce(p_name, '')), 20);
  v_seat int;
  v_status text;
  ls jsonb;
begin
  select * into v_room from rooms where code = btrim(coalesce(p_code, ''));
  if not found then raise exception 'room_not_found'; end if;
  if v_name = '' then v_name := 'Player'; end if;

  perform _lock(v_room.id);
  select * into v_room from rooms where id = v_room.id;
  if v_room.status = 'ended' then raise exception 'game_ended'; end if;
  if v_room.pin is not null and v_room.pin <> '' and btrim(coalesce(p_pin, '')) <> v_room.pin then
    raise exception '%', case when coalesce(btrim(p_pin), '') = '' then 'pin_required' else 'wrong_pin' end;
  end if;
  if v_room.mode = 'tournament' and v_room.status = 'playing' then
    ls := _level_state(v_room.id);
    if coalesce((ls ->> 'idx')::int, 0) >= v_room.rebuy_levels then raise exception 'registration_closed'; end if;
  end if;

  if exists (select 1 from players where room_id = v_room.id and status <> 'left' and lower(name) = lower(v_name)) then
    raise exception 'name_taken';
  end if;
  if (select count(*) from players where room_id = v_room.id and status <> 'left') >= 10 then
    raise exception 'table_full';
  end if;

  v_status := case when v_room.join_approval then 'pending' else 'waiting' end;
  select coalesce(max(seat), 0) + 1 into v_seat from players where room_id = v_room.id;
  insert into players (room_id, name, balance, is_host, status, seat, time_bank)
  values (v_room.id, v_name, v_room.base_balance, false, v_status, v_seat, v_room.time_bank)
  returning * into v_player;
  insert into player_secrets (player_id) values (v_player.id) returning token into v_token;

  if v_status = 'pending' then
    perform _log(v_room.id, v_name || ' asked to join');
  else
    if v_room.status = 'playing' then perform _record(v_room.id, v_player.id, 'buy_in', v_room.base_balance); end if;
    perform _log(v_room.id, v_name || ' joined');
  end if;
  perform _notify(v_room.id);
  return jsonb_build_object('room_id', v_room.id, 'code', v_room.code, 'player_id', v_player.id, 'token', v_token,
                            'pending', v_status = 'pending');
end $$;

create or replace function public.respond_join(p_room uuid, p_player uuid, p_token uuid, p_target uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  t players;
  r rooms;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into t from players where id = p_target and room_id = p_room and status = 'pending' for update;
  if not found then raise exception 'player_not_found'; end if;
  select * into r from rooms where id = p_room;
  if p_accept then
    update players set status = 'waiting' where id = t.id;
    if r.status = 'playing' then perform _record(p_room, t.id, 'buy_in', t.balance); end if;
    perform _log(p_room, t.name || ' joined');
  else
    delete from players where id = t.id;
    perform _log(p_room, 'Host turned away ' || t.name);
  end if;
  perform _notify(p_room);
end $$;

create or replace function public.get_table(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r rooms;
  g game_state;
  t players;
  c clubs;
  v_turn jsonb := null;
  v_pots jsonb := '[]'::jsonb;
  v_can_raise boolean;
  v_deadline timestamptz;
  v_undo text;
begin
  select * into r from rooms where id = p_room;
  if not found then return null; end if;
  select * into g from game_state where room_id = p_room;
  select * into c from clubs where id = r.club_id;

  if g.turn_id is not null then
    select * into t from players where id = g.turn_id;
    v_can_raise := t.bet + t.balance > g.current_bet and (not t.acted or g.current_bet - t.acted_bet >= g.last_raise);
    if r.shot_clock > 0 and g.turn_started_at is not null then
      v_deadline := g.turn_started_at + make_interval(secs => r.shot_clock + t.time_bank);
    end if;
    v_turn := jsonb_build_object(
      'player_id', t.id,
      'to_call', least(greatest(g.current_bet - t.bet, 0), t.balance),
      'can_check', g.current_bet - t.bet <= 0,
      'can_raise', v_can_raise,
      'raise_locked', t.bet + t.balance > g.current_bet and not v_can_raise,
      'min_raise_to', least(g.current_bet + g.last_raise, t.bet + t.balance),
      'max_raise_to', t.bet + t.balance,
      'started_at', g.turn_started_at,
      'clock_at', case when r.shot_clock > 0 then g.turn_started_at + make_interval(secs => r.shot_clock) end,
      'deadline', v_deadline,
      'time_bank', t.time_bank);
  end if;

  if g.stage = 'showdown' then
    select coalesce(jsonb_agg(jsonb_build_object('idx', idx, 'amount', amount, 'eligible', to_jsonb(eligible)) order by idx), '[]'::jsonb)
      into v_pots from _compute_pots(p_room);
  end if;

  select label into v_undo from undo_snapshots
   where room_id = p_room and hand_no = g.hand_no order by id desc limit 1;

  return jsonb_build_object(
    'server_time', now(),
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'status', r.status, 'base_balance', r.base_balance,
      'small_blind', r.small_blind, 'big_blind', r.big_blind, 'require_approval', r.require_approval,
      'ante', r.ante, 'straddle', r.straddle, 'approval_threshold', r.approval_threshold,
      'approval_timeout', r.approval_timeout, 'shot_clock', r.shot_clock, 'time_bank', r.time_bank,
      'buy_in_price', r.buy_in_price, 'currency', r.currency, 'pin', r.pin, 'join_approval', r.join_approval,
      'mode', r.mode, 'blind_levels', r.blind_levels, 'payouts', r.payouts, 'rebuy_levels', r.rebuy_levels,
      'allow_rebuys', r.allow_rebuys,
      'club', case when c.id is null then null else jsonb_build_object('code', c.code, 'name', c.name) end),
    'game', jsonb_build_object(
      'hand_no', g.hand_no, 'stage', g.stage, 'pot', g.pot, 'current_bet', g.current_bet,
      'last_raise', g.last_raise, 'dealer_id', g.dealer_id, 'sb_id', g.sb_id, 'bb_id', g.bb_id,
      'straddle_id', g.straddle_id, 'is_bomb', g.is_bomb, 'bomb_next', g.bomb_next,
      'turn_id', g.turn_id, 'street_done', g.street_done, 'betting_closed', g.betting_closed,
      'uncontested', g.uncontested, 'updated_at', g.updated_at,
      'can_undo', v_undo is not null and r.status = 'playing', 'undo_label', v_undo,
      'level', _level_state(p_room)),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'balance', p.balance, 'is_host', p.is_host, 'is_cohost', p.is_cohost,
        'status', p.status, 'bet', p.bet, 'committed', p.committed, 'acted', p.acted, 'seat', p.seat,
        'time_bank', p.time_bank, 'hands_played', p.hands_played, 'eliminated', p.eliminated_hand is not null,
        'total_in', coalesce((select sum(chips) from ledger l where l.player_id = p.id), 0),
        'buy_ins', coalesce((select count(*) from ledger l where l.player_id = p.id and l.kind in ('buy_in', 'rebuy')), 0))
        order by p.seat)
        from players p where p.room_id = p_room and p.status <> 'left'), '[]'::jsonb),
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'player_id', a.player_id, 'type', a.type, 'amount', a.amount, 'created_at', a.created_at)
        order by a.created_at)
        from actions a where a.room_id = p_room and a.status = 'pending'), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'player_id', q.player_id, 'amount', q.amount, 'created_at', q.created_at)
        order by q.created_at)
        from rebuy_requests q where q.room_id = p_room and q.status = 'pending'), '[]'::jsonb),
    'turn', v_turn,
    'pots', v_pots,
    'prize_pool', jsonb_build_object(
      'entries', (select count(*) from ledger l where l.room_id = p_room and l.kind in ('buy_in', 'rebuy')),
      'money', (select count(*) from ledger l where l.room_id = p_room and l.kind in ('buy_in', 'rebuy')) * r.buy_in_price),
    'results', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player_id', x.player_id, 'name', x.player_name, 'place', x.place, 'entries', x.entries,
        'total_in', x.total_in, 'final_chips', x.final_chips, 'net_chips', x.net_chips, 'paid', x.paid,
        'prize', x.prize, 'net_money', x.net_money) order by x.place, x.player_name)
        from game_results x where x.room_id = p_room), '[]'::jsonb),
    'log', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'hand_no', l.hand_no, 'message', l.message) order by l.id)
        from (select * from game_log where room_id = p_room order by id desc limit 60) l), '[]'::jsonb));
end $$;

-- For a shared screen (a tablet or TV in the middle of the table): the room by its code, PIN if it has one.
create or replace function public.get_table_by_code(p_code text, p_pin text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r rooms;
begin
  select * into r from rooms where code = btrim(coalesce(p_code, ''));
  if not found then raise exception 'room_not_found'; end if;
  if r.pin is not null and r.pin <> '' and btrim(coalesce(p_pin, '')) <> r.pin then
    raise exception '%', case when coalesce(btrim(p_pin), '') = '' then 'pin_required' else 'wrong_pin' end;
  end if;
  return get_table(r.id) - 'requests';
end $$;

create or replace function public.update_settings(
  p_room uuid, p_player uuid, p_token uuid,
  p_buy_in int default null, p_small_blind int default null, p_big_blind int default null,
  p_require_approval boolean default null,
  p_ante int default null, p_straddle boolean default null,
  p_approval_threshold int default null, p_approval_timeout int default null,
  p_shot_clock int default null, p_time_bank int default null,
  p_buy_in_price numeric default null, p_currency text default null,
  p_pin text default null, p_join_approval boolean default null,
  p_mode text default null, p_blind_levels jsonb default null, p_payouts jsonb default null,
  p_rebuy_levels int default null, p_allow_rebuys boolean default null,
  p_club_code text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  v_small int;
  v_big int;
  v_club uuid;
  lvl jsonb;
  total numeric;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into r from rooms where id = p_room;
  if r.status = 'ended' then raise exception 'game_ended'; end if;

  v_small := coalesce(p_small_blind, r.small_blind);
  v_big := coalesce(p_big_blind, r.big_blind);
  if v_small < 1 or v_big < v_small or v_big > 1000000 then raise exception 'bad_blinds'; end if;
  if p_ante is not null and (p_ante < 0 or p_ante > 1000000) then raise exception 'bad_ante'; end if;
  if p_approval_threshold is not null and (p_approval_threshold < 0 or p_approval_threshold > 10000000) then
    raise exception 'bad_setting';
  end if;
  if p_approval_timeout is not null and (p_approval_timeout < 0 or p_approval_timeout > 600) then raise exception 'bad_setting'; end if;
  if p_shot_clock is not null and p_shot_clock <> 0 and (p_shot_clock < 5 or p_shot_clock > 600) then
    raise exception 'bad_shot_clock';
  end if;
  if p_time_bank is not null and (p_time_bank < 0 or p_time_bank > 3600) then raise exception 'bad_setting'; end if;
  if p_buy_in_price is not null and (p_buy_in_price < 0 or p_buy_in_price > 10000000) then raise exception 'bad_price'; end if;
  if p_pin is not null and p_pin <> '' and p_pin !~ '^\d{4,8}$' then raise exception 'bad_pin'; end if;
  if p_mode is not null and p_mode not in ('cash', 'tournament') then raise exception 'bad_setting'; end if;
  if p_rebuy_levels is not null and (p_rebuy_levels < 0 or p_rebuy_levels > 100) then raise exception 'bad_setting'; end if;

  if p_blind_levels is not null then
    if jsonb_typeof(p_blind_levels) <> 'array' or jsonb_array_length(p_blind_levels) > 60 then raise exception 'bad_levels'; end if;
    for lvl in select * from jsonb_array_elements(p_blind_levels) loop
      if coalesce((lvl ->> 'minutes')::numeric, 0) not between 1 and 240 then raise exception 'bad_levels'; end if;
      if not coalesce((lvl ->> 'break')::boolean, false) then
        if coalesce((lvl ->> 'sb')::int, 0) < 1 or coalesce((lvl ->> 'bb')::int, 0) < (lvl ->> 'sb')::int
           or (lvl ->> 'bb')::int > 1000000 or coalesce((lvl ->> 'ante')::int, 0) < 0 then
          raise exception 'bad_levels';
        end if;
      end if;
    end loop;
    if jsonb_array_length(p_blind_levels) > 0 and coalesce((p_blind_levels -> 0 ->> 'break')::boolean, false) then
      raise exception 'bad_levels';
    end if;
  end if;

  if p_payouts is not null then
    if jsonb_typeof(p_payouts) <> 'array' or jsonb_array_length(p_payouts) not between 1 and 20 then raise exception 'bad_payouts'; end if;
    select sum(v::numeric) into total from jsonb_array_elements_text(p_payouts) v;
    if abs(total - 100) > 0.01 or exists (select 1 from jsonb_array_elements_text(p_payouts) v where v::numeric <= 0) then
      raise exception 'bad_payouts';
    end if;
  end if;

  if p_club_code is not null then
    if btrim(p_club_code) = '' then
      v_club := null;
    else
      select id into v_club from clubs where code = upper(btrim(p_club_code));
      if not found then raise exception 'club_not_found'; end if;
    end if;
  end if;

  if r.status <> 'waiting' then
    if p_buy_in is not null and p_buy_in <> r.base_balance then raise exception 'buy_in_locked'; end if;
    if p_buy_in_price is not null and p_buy_in_price <> r.buy_in_price then raise exception 'buy_in_locked'; end if;
    if p_mode is not null and p_mode <> r.mode then raise exception 'mode_locked'; end if;
  end if;

  if p_buy_in is not null and p_buy_in <> r.base_balance then
    if p_buy_in < 1 or p_buy_in > 1000000 then raise exception 'bad_buy_in'; end if;
    update players set balance = p_buy_in where room_id = p_room and status <> 'left';
  end if;
  if p_time_bank is not null and r.status = 'waiting' then
    update players set time_bank = p_time_bank where room_id = p_room;
  end if;

  update rooms
     set base_balance = coalesce(p_buy_in, base_balance), small_blind = v_small, big_blind = v_big,
         require_approval = coalesce(p_require_approval, require_approval),
         ante = coalesce(p_ante, ante), straddle = coalesce(p_straddle, straddle),
         approval_threshold = coalesce(p_approval_threshold, approval_threshold),
         approval_timeout = coalesce(p_approval_timeout, approval_timeout),
         shot_clock = coalesce(p_shot_clock, shot_clock), time_bank = coalesce(p_time_bank, time_bank),
         buy_in_price = coalesce(p_buy_in_price, buy_in_price),
         currency = coalesce(nullif(left(btrim(p_currency), 4), ''), currency),
         pin = case when p_pin is null then pin when p_pin = '' then null else p_pin end,
         join_approval = coalesce(p_join_approval, join_approval),
         mode = coalesce(p_mode, mode), blind_levels = coalesce(p_blind_levels, blind_levels),
         payouts = coalesce(p_payouts, payouts), rebuy_levels = coalesce(p_rebuy_levels, rebuy_levels),
         allow_rebuys = coalesce(p_allow_rebuys, allow_rebuys),
         club_id = case when p_club_code is null then club_id else v_club end
   where id = p_room;

  -- in a tournament the level sets the blinds; show the first level in the lobby
  select * into r from rooms where id = p_room;
  if r.mode = 'tournament' and r.status = 'waiting' and jsonb_array_length(r.blind_levels) > 0 then
    update rooms
       set small_blind = (r.blind_levels -> 0 ->> 'sb')::int, big_blind = (r.blind_levels -> 0 ->> 'bb')::int,
           ante = coalesce((r.blind_levels -> 0 ->> 'ante')::int, 0)
     where id = p_room;
  end if;
  perform _notify(p_room);
end $$;

create or replace function public.start_game(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  p record;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into r from rooms where id = p_room;
  if r.status <> 'waiting' then raise exception 'already_started'; end if;
  if (select count(*) from players where room_id = p_room and status not in ('left', 'pending')) < 2 then
    raise exception 'not_enough_players';
  end if;
  if r.mode = 'tournament' and jsonb_array_length(r.blind_levels) = 0 then raise exception 'no_blind_levels'; end if;

  update rooms set status = 'playing' where id = p_room;
  update players set time_bank = r.time_bank where room_id = p_room;
  for p in select id, balance from players where room_id = p_room and status not in ('left', 'pending') loop
    perform _record(p_room, p.id, 'buy_in', p.balance);
  end loop;
  if r.mode = 'tournament' then
    update game_state set level_idx = 0, level_started_at = now(), paused_at = null where room_id = p_room;
  end if;
  perform _begin_hand(p_room);
  perform _notify(p_room);
end $$;

create or replace function public.submit_action(
  p_room uuid, p_player uuid, p_token uuid, p_type text, p_amount int default 0, p_request uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me players;
  r rooms;
  g game_state;
  v_id uuid;
  v_prev actions;
  v_pay int;
  v_needs boolean;
  v_over numeric;
begin
  perform _auth(p_room, p_player, p_token);
  g := _lock(p_room);
  select * into r from rooms where id = p_room;
  select * into me from players where id = p_player;

  if p_request is not null then
    select * into v_prev from actions where player_id = p_player and request_id = p_request;
    if found then
      return jsonb_build_object('status', case when v_prev.status = 'pending' then 'pending' else 'applied' end,
                                'action_id', v_prev.id, 'repeat', true);
    end if;
  end if;

  perform _apply(p_room, p_player, p_type, p_amount, true);        -- is it legal right now?
  update actions set status = 'cancelled'
   where room_id = p_room and player_id = p_player and status = 'pending';

  -- time used past the shot clock comes out of the time bank
  if r.shot_clock > 0 and g.turn_started_at is not null then
    v_over := extract(epoch from (now() - g.turn_started_at)) - r.shot_clock;
    if v_over > 0 then
      update players set time_bank = greatest(0, time_bank - floor(v_over)::int) where id = p_player;
    end if;
  end if;

  -- Only bets and raises can wait for the host (optionally only big ones). Checks, calls and folds just follow
  -- the betting, so they always apply straight away.
  v_needs := r.require_approval and not (me.is_host or me.is_cohost) and p_type = 'raise';
  if v_needs and r.approval_threshold > 0 then
    v_pay := coalesce(p_amount, 0) - me.bet;
    v_needs := v_pay >= r.approval_threshold;
  end if;

  if not v_needs then
    insert into actions (room_id, player_id, type, amount, status, hand_no, request_id)
    values (p_room, p_player, p_type, p_amount, 'approved', g.hand_no, p_request) returning id into v_id;
    perform _apply(p_room, p_player, p_type, p_amount);
    perform _notify(p_room);
    return jsonb_build_object('status', 'applied', 'action_id', v_id);
  end if;

  insert into actions (room_id, player_id, type, amount, status, hand_no, request_id)
  values (p_room, p_player, p_type, p_amount, 'pending', g.hand_no, p_request) returning id into v_id;
  perform _notify(p_room);
  return jsonb_build_object('status', 'pending', 'action_id', v_id);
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
    update game_state set turn_started_at = now() where room_id = p_room;   -- a fresh clock to choose again
    perform _log(p_room, 'Host sent back ' || v_name || '''s ' || a.type);
  end if;
  perform _notify(p_room);
end $$;

create or replace function public.advance_stage(
  p_room uuid, p_player uuid, p_token uuid, p_to_showdown boolean default false, p_request uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
  v_next text;
  d_seat int;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if _seen(p_room, p_request) then return; end if;
  select * into r from rooms where id = p_room;

  if g.stage not in ('preflop', 'flop', 'turn', 'river') then raise exception 'no_hand_in_progress'; end if;
  if not g.street_done then raise exception 'betting_not_finished'; end if;
  if p_to_showdown and not g.betting_closed and g.stage <> 'river' then raise exception 'betting_not_closed'; end if;

  v_next := case when p_to_showdown then 'showdown'
                 else case g.stage when 'preflop' then 'flop' when 'flop' then 'turn'
                                   when 'turn' then 'river' else 'showdown' end end;

  perform _snapshot(p_room, case v_next when 'showdown' then 'showdown' else 'deal of the ' || v_next end);
  update players set bet = 0, acted = false, acted_bet = 0 where room_id = p_room;
  update game_state
     set stage = v_next, current_bet = 0, last_raise = coalesce(nullif(g.hand_big_blind, 0), r.big_blind), turn_id = null
   where room_id = p_room;
  perform _cancel_pending(p_room);
  perform _log(p_room, case v_next when 'showdown' then 'Showdown' else initcap(v_next) end);

  if v_next = 'showdown' then
    update game_state set street_done = true, betting_closed = true where room_id = p_room;
  else
    select seat into d_seat from players where id = g.dealer_id;
    perform _refresh_street(p_room, d_seat);
  end if;
  perform _notify(p_room);
end $$;

-- p_awards: [{ pot: 0, winners: [ids], run: 1 }]. With p_run_twice, each pot is split in two halves and
-- each half goes to the winners of that run (the first run gets the odd chip).
create or replace function public.award_pots(
  p_room uuid, p_player uuid, p_token uuid, p_awards jsonb default '[]'::jsonb,
  p_run_twice boolean default false, p_request uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  pot record;
  run_no int;
  runs int;
  v_amount int;
  v_winners uuid[];
  v_names text;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if _seen(p_room, p_request) then return; end if;
  if g.stage <> 'showdown' then raise exception 'not_at_showdown'; end if;
  if g.pot > 0 and not exists (select 1 from _compute_pots(p_room)) then raise exception 'no_eligible_players'; end if;

  perform _snapshot(p_room, 'award');
  runs := case when coalesce(p_run_twice, false) then 2 else 1 end;

  for pot in select * from _compute_pots(p_room) order by idx loop
    for run_no in 1 .. (case when cardinality(pot.eligible) = 1 then 1 else runs end) loop
      v_amount := case when cardinality(pot.eligible) = 1 or runs = 1 then pot.amount
                       when run_no = 1 then pot.amount - pot.amount / 2 else pot.amount / 2 end;
      select array_agg(distinct x::uuid) into v_winners
        from (select jsonb_array_elements_text(e -> 'winners') as x
                from jsonb_array_elements(coalesce(p_awards, '[]'::jsonb)) e
               where (e ->> 'pot')::int = pot.idx and coalesce((e ->> 'run')::int, 1) = run_no) s;

      if v_winners is null or cardinality(v_winners) = 0 then
        if cardinality(pot.eligible) = 1 then v_winners := pot.eligible; else raise exception 'missing_award'; end if;
      end if;
      if exists (select 1 from unnest(v_winners) u where not (u = any (pot.eligible))) then
        raise exception 'winner_not_eligible';
      end if;
      if v_amount > 0 then
        v_names := _pay(p_room, v_winners, v_amount);
        perform _log(p_room, v_names || ' win' || case when cardinality(v_winners) = 1 then 's ' else ' ' end || v_amount
                             || case when pot.idx > 0 then ' (side pot ' || pot.idx || ')' else '' end
                             || case when runs = 2 and cardinality(pot.eligible) > 1 then ' (run ' || run_no || ')' else '' end);
      end if;
    end loop;
  end loop;

  update players set bet = 0, committed = 0, acted = false, acted_bet = 0 where room_id = p_room;
  update game_state set stage = 'between', pot = 0, current_bet = 0, turn_id = null where room_id = p_room;
  perform _cancel_pending(p_room);
  perform _notify(p_room);
end $$;

create or replace function public.next_hand(p_room uuid, p_player uuid, p_token uuid, p_request uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if _seen(p_room, p_request) then return; end if;
  select * into r from rooms where id = p_room;
  if r.status <> 'playing' then raise exception 'game_ended'; end if;
  if g.stage <> 'between' then raise exception 'hand_not_finished'; end if;

  if r.mode = 'tournament'
     and (select count(*) from players where room_id = p_room and status not in ('left', 'pending') and balance > 0) <= 1 then
    perform _eliminate(p_room, g.hand_no);
    perform _finish_game(p_room);
    perform _notify(p_room);
    return;
  end if;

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
  select * into t from players where id = p_target and room_id = p_room and status not in ('left', 'pending') for update;
  if not found then raise exception 'player_not_found'; end if;
  if g.stage in ('preflop', 'flop', 'turn', 'river', 'showdown') and t.status in ('active', 'all_in') then
    raise exception 'adjust_between_hands';
  end if;
  v_new := least(10000000, greatest(0, t.balance::bigint + p_delta))::int;
  update players set balance = v_new where id = t.id;
  if (select status from rooms where id = p_room) <> 'waiting' then
    perform _record(p_room, t.id, 'adjust', v_new - t.balance);
  end if;
  perform _forget_undo(p_room);
  perform _log(p_room, 'Host set ' || t.name || '''s chips to ' || v_new);
  perform _notify(p_room);
end $$;

-- ---- undo
create or replace function public.undo_last(p_room uuid, p_player uuid, p_token uuid, p_request uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  s undo_snapshots;
  x jsonb;
  pl jsonb;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if _seen(p_room, p_request) then return; end if;
  if (select status from rooms where id = p_room) <> 'playing' then raise exception 'game_ended'; end if;
  select * into s from undo_snapshots where room_id = p_room and hand_no = g.hand_no order by id desc limit 1;
  if not found then raise exception 'nothing_to_undo'; end if;

  x := s.state -> 'game';
  update game_state
     set pot = (x ->> 'pot')::int, current_bet = (x ->> 'current_bet')::int, stage = x ->> 'stage',
         dealer_id = (x ->> 'dealer_id')::uuid, sb_id = (x ->> 'sb_id')::uuid, bb_id = (x ->> 'bb_id')::uuid,
         straddle_id = (x ->> 'straddle_id')::uuid, turn_id = (x ->> 'turn_id')::uuid,
         last_raise = (x ->> 'last_raise')::int, street_done = (x ->> 'street_done')::boolean,
         betting_closed = (x ->> 'betting_closed')::boolean, uncontested = (x ->> 'uncontested')::boolean,
         hand_big_blind = (x ->> 'hand_big_blind')::int, is_bomb = (x ->> 'is_bomb')::boolean,
         turn_started_at = case when x ->> 'turn_id' is null then null else now() end
   where room_id = p_room;

  for pl in select * from jsonb_array_elements(s.state -> 'players') loop
    update players
       set status = case when status in ('left', 'pending') then status else pl ->> 'status' end,
           balance = (pl ->> 'balance')::int, bet = (pl ->> 'bet')::int, committed = (pl ->> 'committed')::int,
           acted = (pl ->> 'acted')::boolean, acted_bet = coalesce((pl ->> 'acted_bet')::int, 0)
     where id = (pl ->> 'id')::uuid and room_id = p_room;
  end loop;

  -- pots awarded after this point never happened
  delete from hand_wins where room_id = p_room and hand_no = g.hand_no and created_at >= s.created_at;
  delete from undo_snapshots where room_id = p_room and id >= s.id;
  perform _cancel_pending(p_room);

  -- the player on the clock may have left since: move the turn on
  if (select status from players where id = (x ->> 'turn_id')::uuid) = 'left' then
    perform _refresh_street(p_room, (select seat from players where id = (x ->> 'turn_id')::uuid));
  end if;

  perform _log(p_room, 'Host undid ' || s.label);
  perform _notify(p_room);
end $$;

-- ---- host role
create or replace function public.transfer_host(p_room uuid, p_player uuid, p_token uuid, p_target uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t players;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into t from players where id = p_target and room_id = p_room and status not in ('left', 'pending');
  if not found then raise exception 'player_not_found'; end if;
  update players set is_host = false where room_id = p_room and is_host;
  update players set is_host = true, is_cohost = false where id = t.id;
  perform _log(p_room, t.name || ' is now the host');
  perform _notify(p_room);
end $$;

create or replace function public.set_cohost(p_room uuid, p_player uuid, p_token uuid, p_target uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  me players;
  t players;
begin
  me := _auth(p_room, p_player, p_token);
  if not me.is_host then raise exception 'host_only'; end if;
  perform _lock(p_room);
  select * into t from players where id = p_target and room_id = p_room and status not in ('left', 'pending');
  if not found or t.is_host then raise exception 'player_not_found'; end if;
  update players set is_cohost = coalesce(p_on, false) where id = t.id;
  perform _log(p_room, t.name || case when p_on then ' is now a co-host' else ' is no longer a co-host' end);
  perform _notify(p_room);
end $$;

-- ---- rebuys
create or replace function public.request_rebuy(p_room uuid, p_player uuid, p_token uuid, p_amount int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me players;
  r rooms;
  ls jsonb;
  v_amount int;
  v_id uuid;
begin
  me := _auth(p_room, p_player, p_token);
  perform _lock(p_room);
  select * into r from rooms where id = p_room;
  select * into me from players where id = p_player;
  if r.status <> 'playing' then raise exception 'game_not_running'; end if;
  if me.status = 'pending' then raise exception 'unauthorized'; end if;
  if not r.allow_rebuys then raise exception 'rebuys_off'; end if;

  if r.mode = 'tournament' then
    ls := _level_state(p_room);
    if coalesce((ls ->> 'idx')::int, 0) >= r.rebuy_levels then raise exception 'rebuys_closed'; end if;
    if me.balance > 0 or (me.status in ('active', 'all_in')
                          and (select stage from game_state where room_id = p_room) in ('preflop', 'flop', 'turn', 'river', 'showdown')) then
      raise exception 'rebuy_when_out';
    end if;
    v_amount := r.base_balance;
  else
    v_amount := coalesce(p_amount, r.base_balance);
  end if;
  if v_amount < 1 or v_amount > 1000000 then raise exception 'bad_amount'; end if;

  update rebuy_requests set status = 'cancelled' where room_id = p_room and player_id = p_player and status = 'pending';
  insert into rebuy_requests (room_id, player_id, amount) values (p_room, p_player, v_amount) returning id into v_id;
  perform _log(p_room, me.name || ' asks to rebuy for ' || v_amount);
  perform _notify(p_room);
  return jsonb_build_object('request_id', v_id, 'amount', v_amount);
end $$;

create or replace function public.cancel_rebuy(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _auth(p_room, p_player, p_token);
  perform _lock(p_room);
  update rebuy_requests set status = 'cancelled' where room_id = p_room and player_id = p_player and status = 'pending';
  perform _notify(p_room);
end $$;

create or replace function public.resolve_rebuy(p_room uuid, p_player uuid, p_token uuid, p_request uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  q rebuy_requests;
  v_name text;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into q from rebuy_requests where id = p_request and room_id = p_room and status = 'pending' for update;
  if not found then raise exception 'action_gone'; end if;
  if p_approve then
    perform _do_rebuy(p_room, q.player_id, q.amount);
    update rebuy_requests set status = 'approved' where id = q.id;
  else
    update rebuy_requests set status = 'rejected' where id = q.id;
    select name into v_name from players where id = q.player_id;
    perform _log(p_room, 'Host declined ' || v_name || '''s rebuy');
  end if;
  perform _notify(p_room);
end $$;

-- the host adds a rebuy directly (the player handed over cash)
create or replace function public.add_rebuy(p_room uuid, p_player uuid, p_token uuid, p_target uuid, p_amount int default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r rooms;
  t players;
  ls jsonb;
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  select * into r from rooms where id = p_room;
  if r.status <> 'playing' then raise exception 'game_not_running'; end if;
  if r.mode = 'tournament' then
    select * into t from players where id = p_target and room_id = p_room;
    ls := _level_state(p_room);
    if coalesce((ls ->> 'idx')::int, 0) >= r.rebuy_levels then raise exception 'rebuys_closed'; end if;
    if t.balance > 0 then raise exception 'rebuy_when_out'; end if;
    perform _do_rebuy(p_room, p_target, r.base_balance);
  else
    if coalesce(p_amount, r.base_balance) < 1 or coalesce(p_amount, r.base_balance) > 1000000 then raise exception 'bad_amount'; end if;
    perform _do_rebuy(p_room, p_target, coalesce(p_amount, r.base_balance));
  end if;
  update rebuy_requests set status = 'approved' where room_id = p_room and player_id = p_target and status = 'pending';
  perform _notify(p_room);
end $$;

-- ---- table extras
create or replace function public.set_bomb_pot(p_room uuid, p_player uuid, p_token uuid, p_amount int)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _auth(p_room, p_player, p_token, true);
  perform _lock(p_room);
  if coalesce(p_amount, -1) < 0 or p_amount > 1000000 then raise exception 'bad_amount'; end if;
  update game_state set bomb_next = p_amount where room_id = p_room;
  perform _log(p_room, case when p_amount > 0 then 'Next hand is a bomb pot of ' || p_amount || ' each'
                            else 'Bomb pot cancelled' end);
  perform _notify(p_room);
end $$;

create or replace function public.pause_clock(p_room uuid, p_player uuid, p_token uuid, p_paused boolean)
returns void language plpgsql security definer set search_path = public as $$
declare g game_state;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if (select mode from rooms where id = p_room) <> 'tournament' or g.level_started_at is null then
    raise exception 'not_a_tournament';
  end if;
  if p_paused and g.paused_at is null then
    update game_state set paused_at = now() where room_id = p_room;
    perform _log(p_room, 'Clock paused');
  elsif not p_paused and g.paused_at is not null then
    update game_state set level_started_at = level_started_at + (now() - paused_at), paused_at = null where room_id = p_room;
    perform _log(p_room, 'Clock running');
  end if;
  perform _notify(p_room);
end $$;

-- skip to the next level (or end a break early)
create or replace function public.next_level(p_room uuid, p_player uuid, p_token uuid, p_request uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
  ls jsonb;
  lvl jsonb;
  v_idx int;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if _seen(p_room, p_request) then return; end if;
  select * into r from rooms where id = p_room;
  if r.mode <> 'tournament' or g.level_started_at is null then raise exception 'not_a_tournament'; end if;
  ls := _sync_level(p_room);
  v_idx := (ls ->> 'idx')::int + 1;
  if v_idx >= jsonb_array_length(r.blind_levels) then raise exception 'last_level'; end if;
  update game_state
     set level_idx = v_idx, level_started_at = now(), paused_at = case when paused_at is null then null else now() end
   where room_id = p_room;
  lvl := r.blind_levels -> v_idx;
  perform _log(p_room, case when coalesce((lvl ->> 'break')::boolean, false) then 'Break' else
                 'Blinds go up to ' || (lvl ->> 'sb') || '/' || (lvl ->> 'bb')
                 || case when coalesce((lvl ->> 'ante')::int, 0) > 0 then ', ante ' || (lvl ->> 'ante') else '' end end);
  perform _notify(p_room);
end $$;

-- Phones call this every few seconds. It applies whatever a timer decided: actions auto-approved after the
-- approval timeout, and a player who ran out of time (time bank included) checks or folds.
create or replace function public.tick(p_room uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  g game_state;
  r rooms;
  a record;
  t players;
  changed boolean := false;
  v_type text;
begin
  select * into g from game_state where room_id = p_room for update skip locked;
  if not found then return false; end if;               -- someone else is updating the table right now
  select * into r from rooms where id = p_room;
  if r.status <> 'playing' then return false; end if;

  if r.require_approval and r.approval_timeout > 0 then
    for a in
      select ac.id, ac.player_id, ac.type, ac.amount from actions ac
       where ac.room_id = p_room and ac.status = 'pending'
         and ac.created_at < now() - make_interval(secs => r.approval_timeout)
       order by ac.created_at
    loop
      continue when (select status from actions where id = a.id) <> 'pending';
      begin
        perform _log(p_room, (select name from players where id = a.player_id) || '''s ' || a.type
                             || ' was approved automatically');
        perform _apply(p_room, a.player_id, a.type, a.amount);
        update actions set status = 'approved' where id = a.id;
      exception when others then
        update actions set status = 'cancelled' where id = a.id;
      end;
      changed := true;
    end loop;
  end if;

  select * into g from game_state where room_id = p_room;
  if r.shot_clock > 0 and g.turn_id is not null and not g.street_done and g.turn_started_at is not null
     and g.stage in ('preflop', 'flop', 'turn', 'river') then
    select * into t from players where id = g.turn_id;
    if now() > g.turn_started_at + make_interval(secs => r.shot_clock + t.time_bank)
       and not exists (select 1 from actions where room_id = p_room and player_id = t.id and status = 'pending') then
      v_type := case when g.current_bet - t.bet <= 0 then 'check' else 'fold' end;
      update players set time_bank = 0 where id = t.id;
      perform _log(p_room, t.name || ' ran out of time');
      insert into actions (room_id, player_id, type, amount, status, hand_no)
      values (p_room, t.id, v_type, 0, 'approved', g.hand_no);
      perform _apply(p_room, t.id, v_type, 0);
      changed := true;
    end if;
  end if;

  if changed then perform _notify(p_room); end if;
  return changed;
end $$;

-- ---- leaving and ending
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

  if g.stage = 'showdown' and t.status in ('active', 'all_in') then raise exception 'finish_the_hand_first'; end if;

  if r.status = 'waiting' or t.status = 'pending' then
    delete from players where id = p_target;
    perform _log(p_room, t.name || ' left');
    return;
  end if;

  update rebuy_requests set status = 'cancelled' where room_id = p_room and player_id = t.id and status = 'pending';
  perform _forget_undo(p_room);

  if t.status in ('active', 'all_in') and g.stage in ('preflop', 'flop', 'turn', 'river') then
    update players set status = 'left', acted = true, is_cohost = false where id = t.id;
    update actions set status = 'cancelled' where room_id = p_room and player_id = t.id and status = 'pending';
    perform _log(p_room, t.name || ' left the table');
    select count(*) into n_live from players where room_id = p_room and status in ('active', 'all_in');
    if n_live = 1 then
      perform _finish_uncontested(p_room);
    elsif not g.street_done then
      if g.turn_id = t.id then
        perform _refresh_street(p_room, t.seat);
      else
        perform _refresh_street(p_room, coalesce((select seat from players where id = g.turn_id), 1) - 1);
      end if;
    end if;
  else
    update players set status = 'left', is_cohost = false where id = t.id;
    perform _log(p_room, t.name || ' left the table');
  end if;
end $$;

create or replace function public.end_game(p_room uuid, p_player uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g game_state;
begin
  perform _auth(p_room, p_player, p_token, true);
  g := _lock(p_room);
  if g.stage in ('preflop', 'flop', 'turn', 'river', 'showdown') then raise exception 'finish_the_hand_first'; end if;
  if (select status from rooms where id = p_room) = 'ended' then return; end if;
  if (select status from rooms where id = p_room) = 'waiting' then raise exception 'game_not_running'; end if;
  perform _eliminate(p_room, g.hand_no);
  perform _finish_game(p_room);
  perform _notify(p_room);
end $$;

-- ---- history
create or replace function public.get_history(p_room uuid, p_player uuid, p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform _auth(p_room, p_player, p_token);
  return jsonb_build_object(
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.created_at, 'hand_no', l.hand_no, 'message', l.message) order by l.id)
                       from game_log l where l.room_id = p_room), '[]'::jsonb),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object('at', l.created_at, 'hand_no', l.hand_no, 'player', p.name,
                                                            'kind', l.kind, 'chips', l.chips, 'money', l.money) order by l.id)
                          from ledger l join players p on p.id = l.player_id where l.room_id = p_room), '[]'::jsonb),
    'wins', coalesce((select jsonb_agg(jsonb_build_object('hand_no', w.hand_no, 'player', p.name, 'amount', w.amount) order by w.id)
                        from hand_wins w join players p on p.id = w.player_id where w.room_id = p_room), '[]'::jsonb));
end $$;

-- ---- clubs: a regular group's shared history
create or replace function public.create_club(p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := left(btrim(coalesce(p_name, '')), 40);
  v_code text;
  tries int := 0;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if v_name = '' then raise exception 'bad_name'; end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') into v_code
      from generate_series(1, 6);
    begin
      insert into clubs (code, name) values (v_code, v_name);
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 25 then raise exception 'no_room_code_available'; end if;
    end;
  end loop;
  return jsonb_build_object('code', v_code, 'name', v_name);
end $$;

create or replace function public.get_club(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c clubs;
begin
  select * into c from clubs where code = upper(btrim(coalesce(p_code, '')));
  if not found then raise exception 'club_not_found'; end if;
  return jsonb_build_object(
    'club', jsonb_build_object('code', c.code, 'name', c.name, 'created_at', c.created_at,
                               'currency', coalesce((select currency from game_results where club_id = c.id
                                                      order by ended_at desc limit 1), '₹')),
    'leaderboard', coalesce((
      select jsonb_agg(row_to_json(s)::jsonb order by s.net_money desc, s.net_chips desc, s.name)
        from (select (array_agg(player_name order by ended_at desc))[1] as name,
                     count(distinct coalesce(room_id::text, room_code || ended_at::text)) as games,
                     count(*) filter (where place = 1) as wins,
                     sum(net_money) as net_money, sum(net_chips) as net_chips,
                     sum(hands_played) as hands_played, sum(hands_won) as hands_won,
                     max(biggest_pot) as biggest_pot
                from game_results where club_id = c.id
               group by lower(player_name)) s), '[]'::jsonb),
    'games', coalesce((
      select jsonb_agg(row_to_json(gm)::jsonb order by gm.ended_at desc)
        from (select room_code, mode, max(ended_at) as ended_at, count(*) as players,
                     (array_agg(player_name order by place))[1] as winner,
                     sum(case when mode = 'tournament' then paid else 0 end) as prize_pool
                from game_results where club_id = c.id
               group by room_id, room_code, mode
               order by max(ended_at) desc limit 30) gm), '[]'::jsonb));
end $$;

-- ---- running it
create or replace function public.log_client_error(
  p_message text, p_stack text default null, p_url text default null, p_room uuid default null, p_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_message), '') = '' then return; end if;
  -- a crash loop on someone's phone must not flood the table
  if (select count(*) from client_errors where at > now() - interval '1 minute') >= 60 then return; end if;
  insert into client_errors (message, stack, url, room_id, agent)
  values (left(p_message, 1000), left(p_stack, 4000), left(p_url, 500), p_room, left(p_agent, 300));
end $$;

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
  delete from client_errors where at < now() - interval '30 days';
  delete from done_requests where created_at < now() - interval '2 days';
  return n;
end $$;

-- Clean up old tables every night at 03:17 UTC when pg_cron is available (it is on Supabase).
do $cron$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.unschedule(jobid) from cron.job where jobname = 'stackora-cleanup';
      perform cron.schedule('stackora-cleanup', '17 3 * * *', 'select public.purge_stale_rooms(7)');
    exception when others then
      raise notice 'Could not schedule the nightly cleanup (%). Run select public.purge_stale_rooms(7) yourself.', sqlerrm;
    end;
  end if;
end $cron$;

-- ------------------------------------------------------------------ 5. permissions ---
do $$
declare
  f record;
  api text[] := array[
    'create_room', 'join_room', 'get_table', 'get_table_by_code', 'update_settings', 'start_game', 'submit_action',
    'cancel_action', 'resolve_action', 'host_act', 'advance_stage', 'award_pots', 'next_hand', 'adjust_balance',
    'remove_player', 'leave_room', 'end_game', 'respond_join', 'undo_last', 'transfer_host', 'set_cohost',
    'request_rebuy', 'cancel_rebuy', 'resolve_rebuy', 'add_rebuy', 'set_bomb_pot', 'pause_clock', 'next_level',
    'tick', 'get_history', 'create_club', 'get_club', 'log_client_error'];
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (p.proname like '\_%' escape '\' or p.proname = 'purge_stale_rooms' or p.proname = any (api))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;

  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = any (api)
  loop
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;
